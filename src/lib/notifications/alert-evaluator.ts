import { AlertSeverity } from "@prisma/client";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";
import { decryptSettingSecret, isValidWebhookUrl } from "@/lib/notifications/security";

const ADVISORY_LOCK_KEY = 72819401;

export interface AlertThresholds {
  warrantyWarningDays: number;
  warrantyCriticalDays: number;
  eolWarningDays: number;
  subnetUtilizationWarningPct: number;
  credentialRotationWarningDays: number;
  runbookReviewWarningDays: number;
}

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  warrantyWarningDays: 60,
  warrantyCriticalDays: 30,
  eolWarningDays: 90,
  subnetUtilizationWarningPct: 80,
  credentialRotationWarningDays: 14,
  runbookReviewWarningDays: 14,
};

export interface NotificationConfig {
  webhookEnabled: boolean;
  webhookType: "SLACK" | "TEAMS" | "TELEGRAM" | "GENERIC";
  webhookUrl: string;
  telegramChatId?: string;
  smtpEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  smtpTo: string;
}

export async function getAlertThresholds(): Promise<AlertThresholds> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "alert_thresholds" } });
  if (!row || typeof row.value !== "object" || !row.value) return DEFAULT_THRESHOLDS;
  return { ...DEFAULT_THRESHOLDS, ...(row.value as Partial<AlertThresholds>) };
}

export async function getNotificationConfig(): Promise<NotificationConfig | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "notifications" } });
  if (!row || typeof row.value !== "object" || !row.value) return null;
  const raw = row.value as unknown as NotificationConfig;
  return {
    ...raw,
    smtpPass: decryptSettingSecret(raw.smtpPass, "notifications.smtpPass"),
  };
}

export async function dispatchNotificationMessage(
  cfg: NotificationConfig,
  subject: string,
  bodyText: string
): Promise<{ webhookSent: boolean; smtpSent: boolean; errors: string[] }> {
  const errors: string[] = [];
  let webhookSent = false;
  let smtpSent = false;

  if (cfg.webhookEnabled && cfg.webhookUrl) {
    if (!isValidWebhookUrl(cfg.webhookUrl)) {
      errors.push("Webhook URL tidak valid (hanya http:// atau https:// yang diizinkan).");
    } else {
      try {
        let payload: Record<string, unknown>;
        if (cfg.webhookType === "TELEGRAM") {
          payload = {
            chat_id: cfg.telegramChatId || "",
            text: `${subject}\n\n${bodyText}`,
          };
        } else {
          payload = { text: `*${subject}*\n\n${bodyText}` };
        }

        const res = await fetch(cfg.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          errors.push(`Webhook HTTP ${res.status}`);
        } else {
          webhookSent = true;
        }
      } catch (e) {
        errors.push(`Webhook error: ${e instanceof Error ? e.message : "unknown"}`);
      }
    }
  }

  if (cfg.smtpEnabled && cfg.smtpHost && cfg.smtpTo) {
    try {
      const transporter = nodemailer.createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort || 587,
        secure: Boolean(cfg.smtpSecure),
        ...(cfg.smtpUser
          ? { auth: { user: cfg.smtpUser, pass: cfg.smtpPass || "" } }
          : {}),
      });
      await transporter.sendMail({
        from: cfg.smtpFrom || cfg.smtpUser || "ims@localhost",
        to: cfg.smtpTo,
        subject,
        text: bodyText,
      });
      smtpSent = true;
    } catch (e) {
      errors.push(`SMTP error: ${e instanceof Error ? e.message : "unknown"}`);
    }
  }

  return { webhookSent, smtpSent, errors };
}

/**
 * Mengevaluasi seluruh kondisi alert (Garansi/EOL, Lisensi, Rotasi Kredensial, Review Runbook, Subnet >= threshold)
 * dengan proteksi PostgreSQL Advisory Lock agar aman jika dijalankan multi-replica.
 */
export async function runAlertEvaluation(sendExternal = true) {
  const lockRes = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) AS locked
  `;
  if (!lockRes[0]?.locked) {
    return { skipped: true, reason: "Locked by another instance", alertsUpserted: 0 };
  }

  try {
    const thresholds = await getAlertThresholds();
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const warrantyHorizon = new Date(now + thresholds.warrantyWarningDays * dayMs);
    const warrantyCrit = new Date(now + thresholds.warrantyCriticalDays * dayMs);
    const eolHorizon = new Date(now + thresholds.eolWarningDays * dayMs);
    const credHorizon = new Date(now + thresholds.credentialRotationWarningDays * dayMs);
    const rbHorizon = new Date(now + thresholds.runbookReviewWarningDays * dayMs);

    const [assets, licenses, creds, runbooks, subnets] = await Promise.all([
      prisma.asset.findMany({
        where: {
          deletedAt: null,
          OR: [{ warrantyExpiry: { lte: warrantyHorizon } }, { eolDate: { lte: eolHorizon } }],
        },
        select: { id: true, assetTag: true, name: true, warrantyExpiry: true, eolDate: true },
      }),
      prisma.infraLicense.findMany({
        where: { expiryDate: { lte: warrantyHorizon } },
        select: { id: true, name: true, vendor: true, expiryDate: true },
      }),
      prisma.credential.findMany({
        where: {
          deletedAt: null,
          OR: [{ nextRotationAt: { lte: credHorizon } }, { expiresAt: { lte: credHorizon } }],
        },
        select: { id: true, title: true, nextRotationAt: true, expiresAt: true },
      }),
      prisma.runbook.findMany({
        where: {
          deletedAt: null,
          OR: [{ status: "NEEDS_REVIEW" }, { nextReviewAt: { lte: rbHorizon } }],
        },
        select: { id: true, title: true, status: true, nextReviewAt: true },
      }),
      prisma.subnet.findMany({
        select: {
          id: true,
          cidr: true,
          name: true,
          usableHosts: true,
          _count: { select: { allocations: true } },
        },
      }),
    ]);

    const foundAlerts: Array<{
      code: string;
      severity: AlertSeverity;
      title: string;
      message: string;
      entityType: string;
      entityId: string;
    }> = [];

    for (const a of assets) {
      const exp = a.warrantyExpiry || a.eolDate;
      const isCrit = exp ? exp <= warrantyCrit : false;
      foundAlerts.push({
        code: "ASSET_EXPIRING",
        severity: isCrit ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
        title: `Garansi/EOL Aset: ${a.assetTag}`,
        message: `${a.name} (${a.assetTag}) mendekati atau melewati batas garansi/EOL.`,
        entityType: "ASSET",
        entityId: a.id,
      });
    }

    for (const l of licenses) {
      foundAlerts.push({
        code: "LICENSE_EXPIRING",
        severity: AlertSeverity.WARNING,
        title: `Lisensi Expiring: ${l.name}`,
        message: `Lisensi ${l.name} (${l.vendor}) mendekati tanggal kadaluarsa.`,
        entityType: "LICENSE",
        entityId: l.id,
      });
    }

    for (const c of creds) {
      foundAlerts.push({
        code: "CREDENTIAL_ROTATION_DUE",
        severity: AlertSeverity.WARNING,
        title: `Rotasi Kredensial: ${c.title}`,
        message: `Kredensial "${c.title}" mendekati atau melewati jadwal rotasi/expiry.`,
        entityType: "CREDENTIAL",
        entityId: c.id,
      });
    }

    for (const r of runbooks) {
      foundAlerts.push({
        code: "RUNBOOK_REVIEW_DUE",
        severity: AlertSeverity.INFO,
        title: `Review Runbook: ${r.title}`,
        message: `Runbook "${r.title}" berstatus ${r.status} atau melewati jadwal review.`,
        entityType: "RUNBOOK",
        entityId: r.id,
      });
    }

    for (const s of subnets) {
      const pct =
        s.usableHosts > 0 ? Math.round((s._count.allocations / s.usableHosts) * 100) : 0;
      if (pct >= thresholds.subnetUtilizationWarningPct) {
        foundAlerts.push({
          code: "SUBNET_HIGH_UTIL",
          severity: pct >= 90 ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
          title: `Subnet Hampir Penuh: ${s.cidr}`,
          message: `Subnet ${s.cidr} (${s.name}) sudah terpakai ${pct}% (${s._count.allocations}/${s.usableHosts} IP).`,
          entityType: "SUBNET",
          entityId: s.id,
        });
      }
    }

    for (const alert of foundAlerts) {
      await prisma.systemAlert.upsert({
        where: {
          code_entityType_entityId: {
            code: alert.code,
            entityType: alert.entityType,
            entityId: alert.entityId,
          },
        },
        create: alert,
        update: {
          severity: alert.severity,
          title: alert.title,
          message: alert.message,
          isResolved: false,
        },
      });
    }

    let notificationResult = null;
    if (sendExternal && foundAlerts.length > 0) {
      const cfg = await getNotificationConfig();
      if (cfg && (cfg.webhookEnabled || cfg.smtpEnabled)) {
        const lines = foundAlerts
          .slice(0, 20)
          .map((a) => `[${a.severity}] ${a.title} — ${a.message}`)
          .join("\n");
        notificationResult = await dispatchNotificationMessage(
          cfg,
          `[IMS Alert Digest] ${foundAlerts.length} Peringatan Infrastruktur`,
          lines
        );
      }
    }

    return {
      skipped: false,
      alertsUpserted: foundAlerts.length,
      notificationResult,
    };
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY})`;
  }
}
