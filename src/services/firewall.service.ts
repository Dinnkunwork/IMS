import crypto from "node:crypto";
import { AssetCategory, AssetStatus, type FirewallVendor, type Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { parseFirewallConfig } from "@/lib/parsers";
import { computeFirewallRuleDiff } from "@/lib/parsers/types";
import { storageService } from "@/lib/storage/minio";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/utils";
import type {
  firewallRuleCreateSchema,
  firewallRuleUpdateSchema,
  firewallUnitCreateSchema,
  firewallVpnCreateSchema,
} from "@/types/firewall.schemas";

const MAX_CONFIG_BYTES = 10 * 1024 * 1024; // 10 MB

export async function listFirewalls() {
  return prisma.firewallDetail.findMany({
    where: { asset: { deletedAt: null } },
    include: {
      asset: {
        select: {
          id: true,
          assetTag: true,
          name: true,
          hostname: true,
          model: true,
          firmwareVersion: true,
          status: true,
          environment: true,
          site: { select: { id: true, code: true, name: true } },
        },
      },
      _count: {
        select: {
          interfaces: true,
          rules: true,
          vpnTunnels: true,
          configBackups: true,
        },
      },
    },
    orderBy: { asset: { name: "asc" } },
  });
}

export async function getFirewallById(id: string) {
  const fw = await prisma.firewallDetail.findFirst({
    where: { id, asset: { deletedAt: null } },
    include: {
      asset: {
        include: {
          site: { select: { id: true, code: true, name: true } },
          rack: { select: { id: true, code: true, name: true } },
          ipAllocations: { select: { id: true, ipAddress: true, role: true } },
        },
      },
      interfaces: { orderBy: { name: "asc" } },
      rules: {
        include: {
          appLinks: {
            include: {
              application: { select: { id: true, code: true, name: true } },
            },
          },
        },
        orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
      },
      vpnTunnels: { orderBy: { name: "asc" } },
      configBackups: {
        include: {
          uploadedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });
  if (!fw) throw new NotFoundError("Firewall");
  return fw;
}

export async function createFirewallUnit(
  data: z.infer<typeof firewallUnitCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    let assetId = data.existingAssetId ?? null;

    if (assetId) {
      const existing = await tx.asset.findFirst({
        where: { id: assetId, deletedAt: null },
        include: { firewall: true },
      });
      if (!existing) throw new NotFoundError("Asset Firewall");
      if (existing.firewall) {
        throw new ConflictError("FIREWALL_EXISTS", "Asset ini sudah memiliki konfigurasi Firewall.");
      }
    } else {
      if (!data.assetTag || !data.name) {
        throw new ValidationError("Asset Tag dan Nama Firewall wajib diisi jika membuat unit baru.");
      }
      const dup = await tx.asset.findFirst({
        where: { assetTag: data.assetTag, deletedAt: null },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictError("ASSET_TAG_CONFLICT", `Asset Tag "${data.assetTag}" sudah terdaftar.`);
      }
      const createdAsset = await tx.asset.create({
        data: {
          assetTag: data.assetTag,
          name: data.name,
          hostname: data.hostname ?? null,
          category: AssetCategory.FIREWALL,
          status: AssetStatus.ACTIVE,
          environment: data.environment,
          vendor: data.vendor,
          model: data.model ?? null,
          serialNumber: data.serialNumber ?? null,
          firmwareVersion: data.firmwareVersion ?? null,
          siteId: data.siteId ?? null,
        },
      });
      assetId = createdAsset.id;
    }

    const fw = await tx.firewallDetail.create({
      data: {
        assetId,
        vendor: data.vendor,
        haMode: data.haMode,
        haPeerAssetId: data.haPeerAssetId ?? null,
        managementUrl: data.managementUrl ?? null,
      },
      include: { asset: true },
    });

    await recordAuditLog(
      {
        actor,
        action: "FIREWALL_CREATE",
        module: "FIREWALL",
        entityId: fw.id,
        entityLabel: `${fw.asset.assetTag} - ${fw.asset.name} (${fw.vendor})`,
      },
      tx
    );

    return fw;
  });
}

export async function createFirewallRule(
  firewallId: string,
  data: z.infer<typeof firewallRuleCreateSchema>,
  actor: AuditActorContext
) {
  const { applicationIds, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    const fw = await tx.firewallDetail.findUnique({ where: { id: firewallId } });
    if (!fw) throw new NotFoundError("Firewall");

    const rule = await tx.firewallRule.create({
      data: {
        firewallId,
        ...rest,
        ...(applicationIds && applicationIds.length > 0
          ? {
              appLinks: {
                create: applicationIds.map((applicationId) => ({ applicationId })),
              },
            }
          : {}),
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "FIREWALL_RULE_CREATE",
        module: "FIREWALL",
        entityId: rule.id,
        entityLabel: `${rule.name} (${rule.action})`,
      },
      tx
    );
    return rule;
  });
}

export async function updateFirewallRule(
  firewallId: string,
  ruleId: string,
  data: z.infer<typeof firewallRuleUpdateSchema>,
  actor: AuditActorContext
) {
  const { applicationIds, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    const existing = await tx.firewallRule.findUnique({ where: { id: ruleId } });
    if (!existing || existing.firewallId !== firewallId) {
      throw new NotFoundError("Firewall Rule");
    }

    if (applicationIds !== undefined) {
      await tx.firewallRuleAppLink.deleteMany({ where: { firewallRuleId: ruleId } });
    }

    const updated = await tx.firewallRule.update({
      where: { id: ruleId },
      data: {
        ...rest,
        ...(applicationIds !== undefined
          ? {
              appLinks: {
                create: applicationIds.map((applicationId) => ({ applicationId })),
              },
            }
          : {}),
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "FIREWALL_RULE_UPDATE",
        module: "FIREWALL",
        entityId: updated.id,
        entityLabel: updated.name,
      },
      tx
    );
    return updated;
  });
}

export async function deleteFirewallRule(
  firewallId: string,
  ruleId: string,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.firewallRule.findUnique({ where: { id: ruleId } });
    if (!existing || existing.firewallId !== firewallId) {
      throw new NotFoundError("Firewall Rule");
    }
    await tx.firewallRule.delete({ where: { id: ruleId } });
    await recordAuditLog(
      {
        actor,
        action: "FIREWALL_RULE_DELETE",
        module: "FIREWALL",
        entityId: ruleId,
        entityLabel: existing.name,
      },
      tx
    );
  });
}

export async function createFirewallVpn(
  firewallId: string,
  data: z.infer<typeof firewallVpnCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const fw = await tx.firewallDetail.findUnique({ where: { id: firewallId } });
    if (!fw) throw new NotFoundError("Firewall");
    const vpn = await tx.firewallVpnTunnel.create({ data: { firewallId, ...data } });
    await recordAuditLog(
      { actor, action: "FIREWALL_VPN_CREATE", module: "FIREWALL", entityId: vpn.id, entityLabel: vpn.name },
      tx
    );
    return vpn;
  });
}

export async function deleteFirewallVpn(
  firewallId: string,
  vpnId: string,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.firewallVpnTunnel.findUnique({ where: { id: vpnId } });
    if (!existing || existing.firewallId !== firewallId) {
      throw new NotFoundError("VPN Tunnel");
    }
    await tx.firewallVpnTunnel.delete({ where: { id: vpnId } });
    await recordAuditLog(
      { actor, action: "FIREWALL_VPN_DELETE", module: "FIREWALL", entityId: vpnId, entityLabel: existing.name },
      tx
    );
  });
}

// ============================================================
// CONFIG PARSER DRY-RUN PREVIEW & TRANSACTIONAL COMMIT
// ============================================================

export async function previewFirewallConfigImport(params: {
  firewallId: string;
  fileName: string;
  content: string;
  vendorHint?: FirewallVendor;
}) {
  if (Buffer.byteLength(params.content, "utf8") > MAX_CONFIG_BYTES) {
    throw new ValidationError("Ukuran file konfigurasi melebihi batas maksimum 10 MB.");
  }

  const fw = await prisma.firewallDetail.findUnique({
    where: { id: params.firewallId },
    include: {
      rules: {
        select: {
          id: true,
          externalRuleId: true,
          name: true,
          chainOrType: true,
          sourceZone: true,
          sourceAddress: true,
          destZone: true,
          destAddress: true,
          servicePort: true,
          action: true,
          natEnabled: true,
          natDetail: true,
          isEnabled: true,
          isLogged: true,
          ticketNumber: true,
          businessReason: true,
        },
      },
    },
  });
  if (!fw) throw new NotFoundError("Firewall");

  const parsed = parseFirewallConfig(
    params.fileName,
    params.content,
    params.vendorHint ?? fw.vendor
  );
  const diff = computeFirewallRuleDiff(fw.rules, parsed);

  return {
    vendor: parsed.vendor,
    detectedVersion: parsed.detectedVersion,
    hostname: parsed.hostname,
    warnings: parsed.warnings,
    summary: diff.summary,
    ruleDiffs: diff.ruleDiffs,
    interfacesPreview: parsed.interfaces.slice(0, 50),
    vpnPreview: parsed.vpnTunnels.slice(0, 50),
  };
}

export async function commitFirewallConfigImport(params: {
  firewallId: string;
  fileName: string;
  buffer: Buffer;
  vendorHint?: FirewallVendor;
  removeMissing?: boolean;
  notes?: string | null;
  actor: AuditActorContext;
}) {
  if (!params.actor.actorId) {
    throw new ValidationError("Actor user ID diperlukan.");
  }
  if (params.buffer.length === 0 || params.buffer.length > MAX_CONFIG_BYTES) {
    throw new ValidationError("Ukuran file konfigurasi harus antara 1 byte hingga 10 MB.");
  }

  const fw = await prisma.firewallDetail.findUnique({
    where: { id: params.firewallId },
    include: { asset: true, rules: true },
  });
  if (!fw) throw new NotFoundError("Firewall");

  const content = params.buffer.toString("utf8");
  const parsed = parseFirewallConfig(
    params.fileName,
    content,
    params.vendorHint ?? fw.vendor
  );

  // 1. Arsipkan file mentah ke MinIO (ims-firewall-configs) dengan SHA-256
  const safeFile = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "config.txt";
  const objectKey = `firewalls/${fw.id}/${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${safeFile}`;
  const stored = await storageService.putObject({
    category: "firewall",
    objectKey,
    body: params.buffer,
    contentType: "text/plain; charset=utf-8",
  });

  // 2. Transactional Non-Destructive Merge
  return prisma.$transaction(async (tx) => {
    const backup = await tx.firewallConfigBackup.create({
      data: {
        firewallId: fw.id,
        fileName: safeFile,
        objectKey: stored.objectKey,
        fileSizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        vendorFormat: parsed.vendor,
        importedRules: parsed.rules.length,
        uploadedById: params.actor.actorId!,
        notes: params.notes ?? null,
      },
    });

    // Upsert Interfaces
    for (const iface of parsed.interfaces) {
      await tx.firewallInterface.upsert({
        where: { firewallId_name: { firewallId: fw.id, name: iface.name } },
        create: {
          firewallId: fw.id,
          name: iface.name,
          zone: iface.zone ?? null,
          ipCidr: iface.ipCidr ?? null,
          vlanNumber: iface.vlanNumber ?? null,
          role: iface.role ?? null,
          status: iface.status,
          description: iface.description ?? null,
        },
        update: {
          zone: iface.zone ?? null,
          ipCidr: iface.ipCidr ?? null,
          vlanNumber: iface.vlanNumber ?? null,
          role: iface.role ?? null,
          status: iface.status,
          description: iface.description ?? null,
        },
      });
    }

    // Merge Rules — PERTAHANKAN field dokumentasi manual (ticketNumber, businessReason, reviewDueDate, appLinks)
    const existingByExt = new Map<string, (typeof fw.rules)[number]>();
    for (const r of fw.rules) {
      existingByExt.set(r.externalRuleId || r.name, r);
    }
    const seenIds = new Set<string>();
    let createdCount = 0;
    let updatedCount = 0;

    for (const rule of parsed.rules) {
      const existing = existingByExt.get(rule.externalRuleId);
      if (existing) {
        seenIds.add(existing.id);
        await tx.firewallRule.update({
          where: { id: existing.id },
          data: {
            sequence: rule.sequence,
            name: rule.name,
            chainOrType: rule.chainOrType,
            sourceZone: rule.sourceZone ?? null,
            sourceAddress: rule.sourceAddress,
            destZone: rule.destZone ?? null,
            destAddress: rule.destAddress,
            servicePort: rule.servicePort,
            action: rule.action,
            natEnabled: rule.natEnabled,
            natDetail: rule.natDetail ?? null,
            isEnabled: rule.isEnabled,
            isLogged: rule.isLogged,
            // Hanya isi jika belum diisi manual oleh engineer!
            ticketNumber: existing.ticketNumber ?? rule.ticketNumber ?? null,
            businessReason: existing.businessReason ?? rule.businessReason ?? null,
            rawVendorMeta: (rule.rawVendorMeta ?? {}) as Prisma.InputJsonValue,
          },
        });
        updatedCount++;
      } else {
        const created = await tx.firewallRule.create({
          data: {
            firewallId: fw.id,
            externalRuleId: rule.externalRuleId,
            sequence: rule.sequence,
            name: rule.name,
            chainOrType: rule.chainOrType,
            sourceZone: rule.sourceZone ?? null,
            sourceAddress: rule.sourceAddress,
            destZone: rule.destZone ?? null,
            destAddress: rule.destAddress,
            servicePort: rule.servicePort,
            action: rule.action,
            natEnabled: rule.natEnabled,
            natDetail: rule.natDetail ?? null,
            isEnabled: rule.isEnabled,
            isLogged: rule.isLogged,
            ticketNumber: rule.ticketNumber ?? null,
            businessReason: rule.businessReason ?? null,
            rawVendorMeta: (rule.rawVendorMeta ?? {}) as Prisma.InputJsonValue,
          },
        });
        seenIds.add(created.id);
        createdCount++;
      }
    }

    let removedCount = 0;
    if (params.removeMissing) {
      const missingIds = fw.rules.filter((r) => !seenIds.has(r.id)).map((r) => r.id);
      if (missingIds.length > 0) {
        await tx.firewallRule.deleteMany({ where: { id: { in: missingIds } } });
        removedCount = missingIds.length;
      }
    }

    // Sync VPN Tunnels (tambah yang belum ada berdasarkan nama)
    const existingVpns = await tx.firewallVpnTunnel.findMany({
      where: { firewallId: fw.id },
      select: { name: true },
    });
    const existingVpnNames = new Set(existingVpns.map((v) => v.name));
    for (const vpn of parsed.vpnTunnels) {
      if (!existingVpnNames.has(vpn.name)) {
        await tx.firewallVpnTunnel.create({
          data: {
            firewallId: fw.id,
            name: vpn.name,
            vpnType: vpn.vpnType,
            localGateway: vpn.localGateway ?? null,
            remoteGateway: vpn.remoteGateway ?? null,
            localSubnets: vpn.localSubnets ?? null,
            remoteSubnets: vpn.remoteSubnets ?? null,
            encryptionInfo: vpn.encryptionInfo ?? null,
            status: vpn.status,
            notes: vpn.notes ?? null,
          },
        });
      }
    }

    await tx.firewallDetail.update({
      where: { id: fw.id },
      data: { lastConfigSyncAt: new Date() },
    });

    if (parsed.detectedVersion && !fw.asset.firmwareVersion) {
      await tx.asset.update({
        where: { id: fw.assetId },
        data: { firmwareVersion: parsed.detectedVersion },
      });
    }

    await recordAuditLog(
      {
        actor: params.actor,
        action: "FIREWALL_CONFIG_IMPORT",
        module: "FIREWALL",
        entityId: fw.id,
        entityLabel: `${fw.asset.name} — ${safeFile}`,
        metadata: {
          vendor: parsed.vendor,
          createdRules: createdCount,
          updatedRules: updatedCount,
          removedRules: removedCount,
          interfaces: parsed.interfaces.length,
          vpns: parsed.vpnTunnels.length,
          sha256: stored.sha256Checksum,
        },
      },
      tx
    );

    return {
      backup,
      stats: {
        createdRules: createdCount,
        updatedRules: updatedCount,
        removedRules: removedCount,
        interfaces: parsed.interfaces.length,
        vpns: parsed.vpnTunnels.length,
      },
    };
  });
}

export async function downloadFirewallConfigBackup(
  backupId: string,
  actor: AuditActorContext
) {
  const backup = await prisma.firewallConfigBackup.findUnique({
    where: { id: backupId },
    include: { firewall: { include: { asset: { select: { name: true } } } } },
  });
  if (!backup) throw new NotFoundError("Backup Config Firewall");

  // Wajib catat Audit Log untuk download file config mentah
  await recordAuditLog({
    actor,
    action: "FIREWALL_CONFIG_DOWNLOAD",
    module: "FIREWALL",
    entityId: backup.id,
    entityLabel: `${backup.firewall.asset.name} — ${backup.fileName}`,
    metadata: { sha256: backup.sha256Checksum },
  });

  const buffer = await storageService.getObjectBuffer("firewall", backup.objectKey);
  return { backup, buffer };
}
