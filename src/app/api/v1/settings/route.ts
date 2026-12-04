import type { Prisma } from "@prisma/client";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { recordAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  DEFAULT_ASSET_LABEL_SETTINGS,
  hashLabelPassword,
  type AssetLabelSettings,
} from "@/lib/assets/label-auth";
import { sanitizeTagPrefix } from "@/lib/assets/tags";
import {
  DEFAULT_THRESHOLDS,
  type NotificationConfig,
} from "@/lib/notifications/alert-evaluator";
import {
  encryptSettingSecret,
  isValidWebhookUrl,
} from "@/lib/notifications/security";
import { DEFAULT_BRANDING } from "@/lib/reports/types";

const settingsUpdateSchema = z.object({
  company_branding: z
    .object({
      companyName: z.string().min(2).max(150),
      divisionName: z.string().min(2).max(150),
      address: z.string().max(250).default(""),
      logoObjectKey: z.string().nullable().optional(),
      signers: z.object({
        preparedBy: z.string().min(1).max(100),
        reviewedBy: z.string().min(1).max(100),
        approvedBy: z.string().min(1).max(100),
      }),
    })
    .optional(),
  alert_thresholds: z
    .object({
      warrantyWarningDays: z.coerce.number().int().min(1).max(365),
      warrantyCriticalDays: z.coerce.number().int().min(1).max(365),
      eolWarningDays: z.coerce.number().int().min(1).max(730),
      subnetUtilizationWarningPct: z.coerce.number().int().min(50).max(99),
      credentialRotationWarningDays: z.coerce.number().int().min(1).max(180),
      runbookReviewWarningDays: z.coerce.number().int().min(1).max(180),
    })
    .optional(),
  notifications: z
    .object({
      webhookEnabled: z.boolean().default(false),
      webhookType: z.enum(["SLACK", "TEAMS", "TELEGRAM", "GENERIC"]).default("TELEGRAM"),
      webhookUrl: z
        .string()
        .max(500)
        .default("")
        .refine((v) => isValidWebhookUrl(v), {
          message: "Webhook URL harus menggunakan protokol http:// atau https://.",
        }),
      telegramChatId: z.string().max(100).optional().default(""),
      smtpEnabled: z.boolean().default(false),
      smtpHost: z.string().max(200).default(""),
      smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
      smtpSecure: z.boolean().default(false),
      smtpUser: z.string().max(200).default(""),
      smtpPass: z.string().max(200).optional().default(""),
      smtpFrom: z.string().max(200).default(""),
      smtpTo: z.string().max(400).default(""),
    })
    .optional(),
  asset_label_settings: z
    .object({
      assetTagPrefix: z.string().trim().min(2).max(10),
      requirePasswordByDefault: z.boolean().default(true),
      globalLabelPassword: z.string().max(64).optional().default(""),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requirePermission("settings:read", req.headers);
    const rows = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: ["company_branding", "alert_thresholds", "notifications", "asset_label_settings"],
        },
      },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));

    const rawNotif = map.get("notifications") as Partial<NotificationConfig> | undefined;
    const safeNotif = rawNotif
      ? { ...rawNotif, smtpPass: rawNotif.smtpPass ? "••••••••" : "" }
      : {
          webhookEnabled: false,
          webhookType: "TELEGRAM",
          webhookUrl: "",
          telegramChatId: "",
          smtpEnabled: false,
          smtpHost: "",
          smtpPort: 587,
          smtpSecure: false,
          smtpUser: "",
          smtpPass: "",
          smtpFrom: "",
          smtpTo: "",
        };

    const rawLabel = map.get("asset_label_settings") as Partial<AssetLabelSettings> | undefined;
    const safeLabel = {
      assetTagPrefix: sanitizeTagPrefix(rawLabel?.assetTagPrefix),
      requirePasswordByDefault:
        rawLabel?.requirePasswordByDefault ?? DEFAULT_ASSET_LABEL_SETTINGS.requirePasswordByDefault,
      globalLabelPassword: rawLabel?.globalLabelPasswordHash ? "••••••••" : "",
      hasGlobalPassword: Boolean(rawLabel?.globalLabelPasswordHash),
    };

    return jsonOk({
      company_branding: map.get("company_branding") ?? DEFAULT_BRANDING,
      alert_thresholds: map.get("alert_thresholds") ?? DEFAULT_THRESHOLDS,
      notifications: safeNotif,
      asset_label_settings: safeLabel,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requirePermission("settings:write", req.headers);
    const body = await parseJsonBody(req, settingsUpdateSchema);

    await prisma.$transaction(async (tx) => {
      if (body.company_branding) {
        await tx.systemSetting.upsert({
          where: { key: "company_branding" },
          create: {
            key: "company_branding",
            value: body.company_branding as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
          update: {
            value: body.company_branding as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
        });
      }

      if (body.alert_thresholds) {
        await tx.systemSetting.upsert({
          where: { key: "alert_thresholds" },
          create: {
            key: "alert_thresholds",
            value: body.alert_thresholds as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
          update: {
            value: body.alert_thresholds as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
        });
      }

      if (body.notifications) {
        const existing = await tx.systemSetting.findUnique({
          where: { key: "notifications" },
        });
        const existingPass =
          (existing?.value as Partial<NotificationConfig> | undefined)?.smtpPass || "";
        const nextNotif = {
          ...body.notifications,
          smtpPass:
            !body.notifications.smtpPass || body.notifications.smtpPass === "••••••••"
              ? existingPass
              : encryptSettingSecret(body.notifications.smtpPass, "notifications.smtpPass"),
        };

        await tx.systemSetting.upsert({
          where: { key: "notifications" },
          create: {
            key: "notifications",
            value: nextNotif as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
          update: {
            value: nextNotif as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
        });
      }

      if (body.asset_label_settings) {
        const existing = await tx.systemSetting.findUnique({
          where: { key: "asset_label_settings" },
        });
        const existingHash =
          (existing?.value as Partial<AssetLabelSettings> | undefined)?.globalLabelPasswordHash ||
          null;
        const rawPass = body.asset_label_settings.globalLabelPassword?.trim() || "";
        const nextHash =
          !rawPass || rawPass === "••••••••"
            ? existingHash
            : await hashLabelPassword(rawPass);

        const nextLabelVal: AssetLabelSettings = {
          assetTagPrefix: sanitizeTagPrefix(body.asset_label_settings.assetTagPrefix),
          requirePasswordByDefault: body.asset_label_settings.requirePasswordByDefault,
          globalLabelPasswordHash: nextHash,
        };

        await tx.systemSetting.upsert({
          where: { key: "asset_label_settings" },
          create: {
            key: "asset_label_settings",
            value: nextLabelVal as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
          update: {
            value: nextLabelVal as unknown as Prisma.InputJsonValue,
            updatedById: ctx.user.id,
          },
        });
      }

      await recordAuditLog(
        {
          actor: ctx.actor,
          action: "SETTINGS_UPDATED",
          module: "SETTINGS",
          entityLabel: Object.keys(body).join(", "),
        },
        tx
      );
    });

    return jsonOk({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
