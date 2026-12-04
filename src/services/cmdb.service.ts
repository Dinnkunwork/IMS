import { AssetCategory, AssetStatus, Prisma, UserRole, VmStatus } from "@prisma/client";
import type { z } from "zod";
import { hashLabelPassword } from "@/lib/assets/label-auth";
import { isComponentCategory } from "@/lib/assets/tags";
import { hasPermission } from "@/lib/auth/rbac";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { validateRackPlacement } from "@/lib/ipam/cidr";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/utils";
import type {
  applicationCreateSchema,
  applicationUpdateSchema,
  assetCreateSchema,
  assetUpdateSchema,
  licenseCreateSchema,
  licenseUpdateSchema,
  rackCreateSchema,
  rackUpdateSchema,
  siteCreateSchema,
  siteUpdateSchema,
  vmCreateSchema,
  vmUpdateSchema,
} from "@/types/schemas";

// ============================================================
// DASHBOARD & GLOBAL SEARCH
// ============================================================

export async function getDashboardSummary(viewer?: { userId: string; role: UserRole }) {
  const now = new Date();
  const in60Days = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const canReadAllAudit = viewer ? hasPermission(viewer.role, "audit:read_all") : false;
  const canReadOwnAudit = viewer ? hasPermission(viewer.role, "audit:read_own") : false;
  const canReadVaultMeta = viewer ? hasPermission(viewer.role, "vault:read_meta") : false;
  const canReadAllRunbooks = viewer ? hasPermission(viewer.role, "runbooks:read_all") : false;

  const [
    assetCounts,
    assetStatusCounts,
    licenseCount,
    credentialCount,
    vmCount,
    siteCount,
    rackCount,
    appCount,
    subnetStats,
    expiringAssets,
    expiringLicenses,
    credentialsDueRotation,
    runbooksDueReview,
    recentLogs,
  ] = await Promise.all([
    prisma.asset.groupBy({
      by: ["category"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.asset.groupBy({
      by: ["status"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.infraLicense.count(),
    canReadVaultMeta ? prisma.credential.count({ where: { deletedAt: null } }) : Promise.resolve(0),
    prisma.virtualMachine.count({
      where: { deletedAt: null, status: { not: VmStatus.DECOMMISSIONED } },
    }),
    prisma.site.count(),
    prisma.rack.count(),
    prisma.application.count({ where: { deletedAt: null } }),
    prisma.subnet.findMany({
      select: {
        id: true,
        cidr: true,
        name: true,
        usableHosts: true,
        _count: { select: { allocations: true } },
      },
      orderBy: { cidr: "asc" },
    }),
    prisma.asset.findMany({
      where: {
        deletedAt: null,
        OR: [
          { warrantyExpiry: { lte: in60Days } },
          { eolDate: { lte: in60Days } },
        ],
      },
      select: {
        id: true,
        assetTag: true,
        name: true,
        category: true,
        warrantyExpiry: true,
        eolDate: true,
      },
      orderBy: { warrantyExpiry: "asc" },
      take: 10,
    }),
    prisma.infraLicense.findMany({
      where: { expiryDate: { lte: in60Days } },
      select: { id: true, name: true, vendor: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
      take: 10,
    }),
    canReadVaultMeta
      ? prisma.credential.findMany({
          where: {
            deletedAt: null,
            OR: [{ nextRotationAt: { lte: in14Days } }, { expiresAt: { lte: in14Days } }],
          },
          select: { id: true, title: true, type: true, nextRotationAt: true, expiresAt: true },
          orderBy: { nextRotationAt: "asc" },
          take: 10,
        })
      : Promise.resolve([]),
    prisma.runbook.findMany({
      where: {
        deletedAt: null,
        ...(canReadAllRunbooks ? {} : { status: "PUBLISHED" }),
        OR: [{ status: "NEEDS_REVIEW" }, { nextReviewAt: { lte: in14Days } }],
      },
      select: { id: true, title: true, status: true, nextReviewAt: true },
      orderBy: { nextReviewAt: "asc" },
      take: 10,
    }),
    canReadAllAudit || (canReadOwnAudit && viewer?.userId)
      ? prisma.auditLog.findMany({
          where: canReadAllAudit ? {} : { actorId: viewer!.userId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: {
            id: true,
            actorEmail: true,
            action: true,
            module: true,
            entityLabel: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const byCategory: Record<string, number> = {};
  let totalAssets = 0;
  let totalComponents = 0;
  let totalPhysicalDevices = 0;
  for (const row of assetCounts) {
    byCategory[row.category] = row._count._all;
    totalAssets += row._count._all;
    if (isComponentCategory(row.category)) {
      totalComponents += row._count._all;
    } else {
      totalPhysicalDevices += row._count._all;
    }
  }

  const byStatus: Record<string, number> = {};
  for (const row of assetStatusCounts) {
    byStatus[row.status] = row._count._all;
  }

  let totalUsableIps = 0;
  let totalAllocatedIps = 0;
  const highUtilSubnets: Array<{
    id: string;
    cidr: string;
    name: string;
    used: number;
    usable: number;
    pct: number;
  }> = [];

  for (const s of subnetStats) {
    totalUsableIps += s.usableHosts;
    totalAllocatedIps += s._count.allocations;
    const pct = s.usableHosts > 0 ? Math.round((s._count.allocations / s.usableHosts) * 100) : 0;
    if (pct >= 80) {
      highUtilSubnets.push({
        id: s.id,
        cidr: s.cidr,
        name: s.name,
        used: s._count.allocations,
        usable: s.usableHosts,
        pct,
      });
    }
  }

  return {
    kpi: {
      totalAssets,
      totalPhysicalDevices,
      totalComponents,
      totalLicenses: licenseCount,
      totalCredentials: credentialCount,
      canReadVaultMeta,
      physicalServers: byCategory[AssetCategory.PHYSICAL_SERVER] || 0,
      firewalls: byCategory[AssetCategory.FIREWALL] || 0,
      networkDevices:
        (byCategory[AssetCategory.SWITCH] || 0) +
        (byCategory[AssetCategory.ROUTER] || 0) +
        (byCategory[AssetCategory.ACCESS_POINT] || 0) +
        (byCategory[AssetCategory.LOAD_BALANCER] || 0),
      storageAndUps:
        (byCategory[AssetCategory.STORAGE] || 0) + (byCategory[AssetCategory.UPS] || 0),
      ramModules: byCategory[AssetCategory.COMPONENT_RAM] || 0,
      storageDrives: byCategory[AssetCategory.COMPONENT_STORAGE] || 0,
      otherComponents:
        (byCategory[AssetCategory.COMPONENT_NIC_SFP] || 0) +
        (byCategory[AssetCategory.COMPONENT_PSU] || 0) +
        (byCategory[AssetCategory.COMPONENT_CPU] || 0),
      totalVms: vmCount,
      totalApplications: appCount,
      totalSites: siteCount,
      totalRacks: rackCount,
      totalSubnets: subnetStats.length,
      totalAllocatedIps,
      totalUsableIps,
    },
    assetDistribution: {
      byStatus: {
        ACTIVE: byStatus[AssetStatus.ACTIVE] || 0,
        SPARE: byStatus[AssetStatus.SPARE] || 0,
        MAINTENANCE: byStatus[AssetStatus.MAINTENANCE] || 0,
        STAGING: byStatus[AssetStatus.STAGING] || 0,
        DECOMMISSIONED: byStatus[AssetStatus.DECOMMISSIONED] || 0,
      },
    },
    alerts: {
      expiringAssets,
      expiringLicenses,
      highUtilSubnets,
      credentialsDueRotation,
      runbooksDueReview,
    },
    recentLogs,
    canViewAuditLogs: canReadAllAudit || canReadOwnAudit,
  };
}

export async function globalSearch(
  query: string,
  options?: { includeUnpublishedRunbooks?: boolean; includeVaultMeta?: boolean }
) {
  const q = query.trim();
  if (q.length < 2) {
    return { assets: [], vms: [], applications: [], ips: [], sites: [], runbooks: [], credentials: [] };
  }

  const [assets, vms, applications, ips, sites, runbooks, credentials] = await Promise.all([
    prisma.asset.findMany({
      where: {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { assetTag: { contains: q, mode: "insensitive" } },
          { hostname: { contains: q, mode: "insensitive" } },
          { serialNumber: { contains: q, mode: "insensitive" } },
          { vendor: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, assetTag: true, name: true, hostname: true, category: true, status: true },
      take: 6,
    }),
    prisma.virtualMachine.findMany({
      where: {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { hostname: { contains: q, mode: "insensitive" } },
          { osName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, hostname: true, status: true, environment: true },
      take: 6,
    }),
    prisma.application.findMany({
      where: {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
          { url: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, code: true, name: true, criticality: true, environment: true },
      take: 6,
    }),
    prisma.ipAllocation.findMany({
      where: {
        OR: [
          { ipAddress: { contains: q, mode: "insensitive" } },
          { dnsName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        ipAddress: true,
        dnsName: true,
        status: true,
        subnetId: true,
        subnet: { select: { cidr: true, name: true } },
        asset: { select: { id: true, name: true } },
        vm: { select: { id: true, name: true } },
      },
      take: 6,
    }),
    prisma.site.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, code: true, name: true, type: true },
      take: 4,
    }),
    prisma.runbook.findMany({
      where: {
        deletedAt: null,
        ...(options?.includeUnpublishedRunbooks ? {} : { status: "PUBLISHED" }),
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { slug: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, title: true, category: true, status: true },
      take: 6,
    }),
    options?.includeVaultMeta
      ? prisma.credential.findMany({
          where: {
            deletedAt: null,
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
              { targetHostUrl: { contains: q, mode: "insensitive" } },
            ],
          },
          select: { id: true, title: true, type: true, environment: true },
          take: 5,
        })
      : Promise.resolve([]),
  ]);

  return { assets, vms, applications, ips, sites, runbooks, credentials };
}

// ============================================================
// SITES & RACKS
// ============================================================

export async function listSites() {
  return prisma.site.findMany({
    include: {
      _count: {
        select: {
          racks: true,
          assets: { where: { deletedAt: null } },
          subnets: true,
        },
      },
    },
    orderBy: { code: "asc" },
  });
}

export async function createSite(
  data: z.infer<typeof siteCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const site = await tx.site.create({ data });
    await recordAuditLog(
      { actor, action: "SITE_CREATE", module: "SITE", entityId: site.id, entityLabel: `${site.code} - ${site.name}` },
      tx
    );
    return site;
  });
}

export async function updateSite(
  id: string,
  data: z.infer<typeof siteUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const site = await tx.site.update({ where: { id }, data });
    await recordAuditLog(
      { actor, action: "SITE_UPDATE", module: "SITE", entityId: site.id, entityLabel: `${site.code} - ${site.name}` },
      tx
    );
    return site;
  });
}

export async function deleteSite(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.site.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Site");
    await tx.site.delete({ where: { id } });
    await recordAuditLog(
      { actor, action: "SITE_DELETE", module: "SITE", entityId: id, entityLabel: `${existing.code} - ${existing.name}` },
      tx
    );
  });
}

export async function listRacks(siteId?: string) {
  return prisma.rack.findMany({
    where: siteId ? { siteId } : undefined,
    include: {
      site: { select: { id: true, code: true, name: true } },
      assets: {
        where: { deletedAt: null },
        select: {
          id: true,
          assetTag: true,
          name: true,
          category: true,
          status: true,
          uStart: true,
          uHeight: true,
          vendor: true,
          model: true,
        },
        orderBy: { uStart: "desc" },
      },
    },
    orderBy: [{ site: { code: "asc" } }, { code: "asc" }],
  });
}

export async function getRackById(id: string) {
  const rack = await prisma.rack.findUnique({
    where: { id },
    include: {
      site: { select: { id: true, code: true, name: true } },
      assets: {
        where: { deletedAt: null },
        select: {
          id: true,
          assetTag: true,
          name: true,
          hostname: true,
          category: true,
          status: true,
          uStart: true,
          uHeight: true,
          vendor: true,
          model: true,
        },
        orderBy: { uStart: "desc" },
      },
    },
  });
  if (!rack) throw new NotFoundError("Rack");
  return rack;
}

export async function createRack(
  data: z.infer<typeof rackCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const rack = await tx.rack.create({
      data: {
        ...data,
        powerCapKw: data.powerCapKw != null ? new Prisma.Decimal(data.powerCapKw) : null,
      },
    });
    await recordAuditLog(
      { actor, action: "RACK_CREATE", module: "RACK", entityId: rack.id, entityLabel: `${rack.code} - ${rack.name}` },
      tx
    );
    return rack;
  });
}

export async function updateRack(
  id: string,
  data: z.infer<typeof rackUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const rack = await tx.rack.update({
      where: { id },
      data: {
        ...data,
        powerCapKw:
          data.powerCapKw === undefined
            ? undefined
            : data.powerCapKw === null
              ? null
              : new Prisma.Decimal(data.powerCapKw),
      },
    });
    await recordAuditLog(
      { actor, action: "RACK_UPDATE", module: "RACK", entityId: rack.id, entityLabel: `${rack.code} - ${rack.name}` },
      tx
    );
    return rack;
  });
}

export async function deleteRack(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.rack.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Rack");
    await tx.rack.delete({ where: { id } });
    await recordAuditLog(
      { actor, action: "RACK_DELETE", module: "RACK", entityId: id, entityLabel: `${existing.code} - ${existing.name}` },
      tx
    );
  });
}

// ============================================================
// ASSETS & PHYSICAL SERVERS
// ============================================================

export function validateAssetSiteRackConsistency(
  siteId: string | null | undefined,
  rackSiteId: string
): string {
  if (siteId && siteId !== rackSiteId) {
    throw new ValidationError(
      "Rack yang dipilih tidak berada di Site yang sama dengan Aset. Pilih Rack dari Site yang sesuai."
    );
  }
  return siteId || rackSiteId;
}

async function assertAssetRackValid(
  tx: Prisma.TransactionClient,
  rackId: string | null | undefined,
  uStart: number | null | undefined,
  uHeight: number | null | undefined,
  siteId?: string | null,
  ignoreAssetId?: string
): Promise<string | null | undefined> {
  if (!rackId) return siteId;
  const rack = await tx.rack.findUnique({
    where: { id: rackId },
    include: {
      assets: {
        where: { deletedAt: null },
        select: { id: true, name: true, uStart: true, uHeight: true },
      },
    },
  });
  if (!rack) throw new NotFoundError("Rack");

  const resolvedSiteId = validateAssetSiteRackConsistency(siteId, rack.siteId);

  if (uStart != null && uHeight != null) {
    const check = validateRackPlacement({
      uStart,
      uHeight,
      totalUnits: rack.totalUnits,
      existingAssets: rack.assets,
      ignoreAssetId,
    });
    if (!check.valid) {
      throw new ConflictError("RACK_SLOT_CONFLICT", check.reason);
    }
  }
  return resolvedSiteId;
}

export async function listAssets(filters: {
  search?: string;
  category?: AssetCategory;
  status?: AssetStatus;
  siteId?: string;
  skip?: number;
  take?: number;
}) {
  const where: Prisma.AssetWhereInput = {
    deletedAt: null,
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.siteId ? { siteId: filters.siteId } : {}),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: "insensitive" } },
            { assetTag: { contains: filters.search, mode: "insensitive" } },
            { hostname: { contains: filters.search, mode: "insensitive" } },
            { serialNumber: { contains: filters.search, mode: "insensitive" } },
            { vendor: { contains: filters.search, mode: "insensitive" } },
            { model: { contains: filters.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      include: {
        site: { select: { id: true, code: true, name: true } },
        rack: { select: { id: true, code: true, name: true } },
        parentAsset: { select: { id: true, assetTag: true, name: true } },
        physicalServer: true,
        ipAllocations: {
          select: { id: true, ipAddress: true, role: true, interfaceName: true },
          orderBy: { ipNumeric: "asc" },
        },
        _count: {
          select: {
            hostedVms: { where: { deletedAt: null } },
            licenses: true,
            components: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: [{ assetTag: "asc" }],
      skip: filters.skip ?? 0,
      take: filters.take ?? 50,
    }),
    prisma.asset.count({ where }),
  ]);

  return { items, total };
}

export async function getAssetById(id: string) {
  const asset = await prisma.asset.findFirst({
    where: { id, deletedAt: null },
    include: {
      site: true,
      rack: true,
      parentAsset: { select: { id: true, assetTag: true, name: true, category: true } },
      components: {
        where: { deletedAt: null },
        select: {
          id: true,
          assetTag: true,
          name: true,
          category: true,
          status: true,
          vendor: true,
          model: true,
          serialNumber: true,
          componentSpec: true,
        },
        orderBy: [{ category: "asc" }, { assetTag: "asc" }],
      },
      physicalServer: true,
      firewall: true,
      hostedVms: {
        where: { deletedAt: null },
        include: {
          ipAllocations: { select: { id: true, ipAddress: true, role: true } },
        },
        orderBy: { name: "asc" },
      },
      licenses: { orderBy: { expiryDate: "asc" } },
      ipAllocations: {
        include: { subnet: { select: { id: true, cidr: true, name: true } } },
        orderBy: { ipNumeric: "asc" },
      },
      applicationHosts: {
        include: {
          application: { select: { id: true, code: true, name: true, criticality: true } },
        },
      },
      credentialLinks: {
        where: { credential: { deletedAt: null } },
        include: {
          credential: {
            select: { id: true, title: true, type: true, username: true, environment: true },
          },
        },
      },
    },
  });
  if (!asset) throw new NotFoundError("Aset");
  const { labelAccessPasswordHash, ...safeAsset } = asset;
  return {
    ...safeAsset,
    hasCustomLabelPassword: Boolean(labelAccessPasswordHash),
  };
}

export async function createAsset(
  data: z.infer<typeof assetCreateSchema>,
  actor: AuditActorContext
) {
  const { physicalServer, purchasePrice, labelPassword, componentSpec, ...rest } = data;
  const labelAccessPasswordHash = labelPassword ? await hashLabelPassword(labelPassword) : null;

  return prisma.$transaction(async (tx) => {
    const dupTag = await tx.asset.findFirst({
      where: { assetTag: rest.assetTag, deletedAt: null },
      select: { id: true },
    });
    if (dupTag) {
      throw new ConflictError("ASSET_TAG_CONFLICT", `Asset Tag "${rest.assetTag}" sudah terdaftar.`);
    }

    if (rest.serialNumber) {
      const dupSn = await tx.asset.findFirst({
        where: { serialNumber: rest.serialNumber, deletedAt: null },
        select: { id: true },
      });
      if (dupSn) {
        throw new ConflictError(
          "SERIAL_NUMBER_CONFLICT",
          `Serial Number "${rest.serialNumber}" sudah terdaftar.`
        );
      }
    }

    if (rest.parentAssetId) {
      const parent = await tx.asset.findFirst({
        where: { id: rest.parentAssetId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) throw new NotFoundError("Parent Asset");
    }

    const resolvedSiteId = await assertAssetRackValid(
      tx,
      rest.rackId,
      rest.uStart,
      rest.uHeight,
      rest.siteId
    );

    const asset = await tx.asset.create({
      data: {
        ...rest,
        siteId: resolvedSiteId ?? rest.siteId,
        purchasePrice: purchasePrice != null ? new Prisma.Decimal(purchasePrice) : null,
        componentSpec:
          componentSpec !== undefined
            ? (componentSpec as Prisma.InputJsonValue)
            : undefined,
        ...(labelAccessPasswordHash ? { labelAccessPasswordHash } : {}),
        ...(rest.category === AssetCategory.PHYSICAL_SERVER && physicalServer
          ? { physicalServer: { create: physicalServer } }
          : {}),
      },
      include: { physicalServer: true, site: true, rack: true },
    });

    await recordAuditLog(
      {
        actor,
        action: "ASSET_CREATE",
        module: "ASSET",
        entityId: asset.id,
        entityLabel: `${asset.assetTag} - ${asset.name}`,
        metadata: { category: asset.category, status: asset.status },
      },
      tx
    );

    return asset;
  });
}

export async function updateAsset(
  id: string,
  data: z.infer<typeof assetUpdateSchema>,
  actor: AuditActorContext
) {
  const { physicalServer, purchasePrice, labelPassword, componentSpec, ...rest } = data;
  const labelAccessPasswordHash =
    labelPassword && labelPassword.length >= 4 ? await hashLabelPassword(labelPassword) : undefined;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.asset.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Aset");

    if (rest.parentAssetId) {
      if (rest.parentAssetId === id) {
        throw new ValidationError("Aset tidak dapat menjadi parent bagi dirinya sendiri.");
      }
      const parent = await tx.asset.findFirst({
        where: { id: rest.parentAssetId, deletedAt: null },
        select: { id: true },
      });
      if (!parent) throw new NotFoundError("Parent Asset");
    }

    const targetSiteId = rest.siteId !== undefined ? rest.siteId : existing.siteId;
    const targetRackId = rest.rackId !== undefined ? rest.rackId : existing.rackId;
    const targetUStart = rest.uStart !== undefined ? rest.uStart : existing.uStart;
    const targetUHeight = rest.uHeight !== undefined ? rest.uHeight : existing.uHeight;
    const resolvedSiteId = await assertAssetRackValid(
      tx,
      targetRackId,
      targetUStart,
      targetUHeight,
      targetSiteId,
      id
    );

    const asset = await tx.asset.update({
      where: { id },
      data: {
        ...rest,
        ...(resolvedSiteId !== undefined && resolvedSiteId !== existing.siteId
          ? { siteId: resolvedSiteId }
          : {}),
        purchasePrice:
          purchasePrice === undefined
            ? undefined
            : purchasePrice === null
              ? null
              : new Prisma.Decimal(purchasePrice),
        ...(componentSpec !== undefined
          ? {
              componentSpec:
                componentSpec === null
                  ? Prisma.JsonNull
                  : (componentSpec as Prisma.InputJsonValue),
            }
          : {}),
        ...(labelAccessPasswordHash ? { labelAccessPasswordHash } : {}),
        ...(physicalServer
          ? {
              physicalServer: {
                upsert: {
                  create: physicalServer,
                  update: physicalServer,
                },
              },
            }
          : {}),
      },
      include: { physicalServer: true, site: true, rack: true },
    });

    await recordAuditLog(
      {
        actor,
        action: "ASSET_UPDATE",
        module: "ASSET",
        entityId: asset.id,
        entityLabel: `${asset.assetTag} - ${asset.name}`,
      },
      tx
    );

    return asset;
  });
}

export async function softDeleteAsset(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.asset.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Aset");

    const boundIps = await tx.ipAllocation.findMany({
      where: { assetId: id },
      select: { ipAddress: true },
    });
    if (boundIps.length > 0) {
      await tx.ipAllocation.deleteMany({ where: { assetId: id } });
    }

    await tx.asset.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: AssetStatus.DECOMMISSIONED,
        rackId: null,
        uStart: null,
        uHeight: null,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "ASSET_DELETE",
        module: "ASSET",
        entityId: id,
        entityLabel: `${existing.assetTag} - ${existing.name}`,
        metadata:
          boundIps.length > 0
            ? { releasedIps: boundIps.map((i) => i.ipAddress) }
            : undefined,
      },
      tx
    );
  });
}

// ============================================================
// INFRASTRUCTURE LICENSES
// ============================================================

export async function listLicenses() {
  return prisma.infraLicense.findMany({
    include: {
      asset: { select: { id: true, assetTag: true, name: true } },
    },
    orderBy: [{ expiryDate: "asc" }, { name: "asc" }],
  });
}

export async function createLicense(
  data: z.infer<typeof licenseCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const license = await tx.infraLicense.create({ data });
    await recordAuditLog(
      {
        actor,
        action: "LICENSE_CREATE",
        module: "LICENSE",
        entityId: license.id,
        entityLabel: `${license.name} (${license.vendor})`,
      },
      tx
    );
    return license;
  });
}

export async function updateLicense(
  id: string,
  data: z.infer<typeof licenseUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const license = await tx.infraLicense.update({ where: { id }, data });
    await recordAuditLog(
      { actor, action: "LICENSE_UPDATE", module: "LICENSE", entityId: license.id, entityLabel: license.name },
      tx
    );
    return license;
  });
}

export async function deleteLicense(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.infraLicense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Lisensi");
    await tx.infraLicense.delete({ where: { id } });
    await recordAuditLog(
      { actor, action: "LICENSE_DELETE", module: "LICENSE", entityId: id, entityLabel: existing.name },
      tx
    );
  });
}

// ============================================================
// VIRTUAL MACHINES
// ============================================================

export async function listVms(filters: {
  search?: string;
  hostAssetId?: string;
  status?: VmStatus;
  skip?: number;
  take?: number;
}) {
  const where: Prisma.VirtualMachineWhereInput = {
    deletedAt: null,
    ...(filters.hostAssetId ? { hostAssetId: filters.hostAssetId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { name: { contains: filters.search, mode: "insensitive" } },
            { hostname: { contains: filters.search, mode: "insensitive" } },
            { osName: { contains: filters.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.virtualMachine.findMany({
      where,
      include: {
        hostAsset: { select: { id: true, assetTag: true, name: true } },
        ipAllocations: {
          select: { id: true, ipAddress: true, role: true, interfaceName: true },
          orderBy: { ipNumeric: "asc" },
        },
        applicationHosts: {
          include: {
            application: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: { name: "asc" },
      skip: filters.skip ?? 0,
      take: filters.take ?? 50,
    }),
    prisma.virtualMachine.count({ where }),
  ]);

  return { items, total };
}

export async function createVm(
  data: z.infer<typeof vmCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    if (data.hostAssetId) {
      const host = await tx.asset.findFirst({
        where: { id: data.hostAssetId, deletedAt: null },
        select: { id: true, category: true },
      });
      if (!host) throw new NotFoundError("Host Physical Server");
      if (host.category !== AssetCategory.PHYSICAL_SERVER) {
        throw new ValidationError("Host VM harus bertipe PHYSICAL_SERVER.");
      }
    }

    const vm = await tx.virtualMachine.create({
      data,
      include: { hostAsset: { select: { id: true, assetTag: true, name: true } } },
    });

    await recordAuditLog(
      { actor, action: "VM_CREATE", module: "VM", entityId: vm.id, entityLabel: vm.name },
      tx
    );

    return vm;
  });
}

export async function updateVm(
  id: string,
  data: z.infer<typeof vmUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.virtualMachine.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("VM Server");

    const vm = await tx.virtualMachine.update({
      where: { id },
      data,
      include: { hostAsset: { select: { id: true, assetTag: true, name: true } } },
    });

    await recordAuditLog(
      { actor, action: "VM_UPDATE", module: "VM", entityId: vm.id, entityLabel: vm.name },
      tx
    );

    return vm;
  });
}

export async function softDeleteVm(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.virtualMachine.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("VM Server");

    const boundIps = await tx.ipAllocation.findMany({
      where: { vmId: id },
      select: { ipAddress: true },
    });
    if (boundIps.length > 0) {
      await tx.ipAllocation.deleteMany({ where: { vmId: id } });
    }

    await tx.virtualMachine.update({
      where: { id },
      data: { deletedAt: new Date(), status: VmStatus.DECOMMISSIONED },
    });

    await recordAuditLog(
      {
        actor,
        action: "VM_DELETE",
        module: "VM",
        entityId: id,
        entityLabel: existing.name,
        metadata:
          boundIps.length > 0
            ? { releasedIps: boundIps.map((i) => i.ipAddress) }
            : undefined,
      },
      tx
    );
  });
}

// ============================================================
// APPLICATIONS / SERVICES
// ============================================================

export async function listApplications(search?: string) {
  return prisma.application.findMany({
    where: {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { code: { contains: search, mode: "insensitive" } },
              { techStack: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      hosts: {
        include: {
          asset: { select: { id: true, assetTag: true, name: true } },
          vm: { select: { id: true, name: true, hostname: true } },
        },
      },
    },
    orderBy: [{ criticality: "asc" }, { name: "asc" }],
  });
}

export async function createApplication(
  data: z.infer<typeof applicationCreateSchema>,
  actor: AuditActorContext
) {
  const { hosts, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    const dup = await tx.application.findFirst({
      where: { code: rest.code, deletedAt: null },
      select: { id: true },
    });
    if (dup) {
      throw new ConflictError("APP_CODE_CONFLICT", `Kode aplikasi "${rest.code}" sudah digunakan.`);
    }

    const app = await tx.application.create({
      data: {
        ...rest,
        ...(hosts && hosts.length > 0
          ? {
              hosts: {
                create: hosts.map((h) => ({
                  assetId: h.assetId ?? null,
                  vmId: h.vmId ?? null,
                  role: h.role ?? null,
                })),
              },
            }
          : {}),
      },
      include: { hosts: true },
    });

    await recordAuditLog(
      {
        actor,
        action: "APPLICATION_CREATE",
        module: "APPLICATION",
        entityId: app.id,
        entityLabel: `${app.code} - ${app.name}`,
      },
      tx
    );
    return app;
  });
}

export async function updateApplication(
  id: string,
  data: z.infer<typeof applicationUpdateSchema>,
  actor: AuditActorContext
) {
  const { hosts, ...rest } = data;
  return prisma.$transaction(async (tx) => {
    const existing = await tx.application.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Aplikasi");

    if (hosts !== undefined) {
      await tx.applicationHost.deleteMany({ where: { applicationId: id } });
    }

    const app = await tx.application.update({
      where: { id },
      data: {
        ...rest,
        ...(hosts !== undefined
          ? {
              hosts: {
                create: hosts.map((h) => ({
                  assetId: h.assetId ?? null,
                  vmId: h.vmId ?? null,
                  role: h.role ?? null,
                })),
              },
            }
          : {}),
      },
      include: { hosts: true },
    });

    await recordAuditLog(
      {
        actor,
        action: "APPLICATION_UPDATE",
        module: "APPLICATION",
        entityId: app.id,
        entityLabel: `${app.code} - ${app.name}`,
      },
      tx
    );
    return app;
  });
}

export async function softDeleteApplication(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.application.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Aplikasi");
    await tx.application.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordAuditLog(
      {
        actor,
        action: "APPLICATION_DELETE",
        module: "APPLICATION",
        entityId: id,
        entityLabel: `${existing.code} - ${existing.name}`,
      },
      tx
    );
  });
}
