import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { ipToBigInt, isIpInCidr, parseCidr } from "@/lib/ipam/cidr";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/utils";
import type {
  ipAllocationCreateSchema,
  ipAllocationUpdateSchema,
  subnetCreateSchema,
  subnetUpdateSchema,
  vlanCreateSchema,
  vlanUpdateSchema,
} from "@/types/schemas";

// ============================================================
// VLANS
// ============================================================

export async function listVlans(siteId?: string) {
  return prisma.vlan.findMany({
    where: siteId ? { siteId } : undefined,
    include: {
      site: { select: { id: true, code: true, name: true } },
      _count: { select: { subnets: true } },
    },
    orderBy: [{ vlanNumber: "asc" }],
  });
}

export async function createVlan(
  data: z.infer<typeof vlanCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const vlan = await tx.vlan.create({ data });
    await recordAuditLog(
      {
        actor,
        action: "VLAN_CREATE",
        module: "IPAM",
        entityId: vlan.id,
        entityLabel: `VLAN ${vlan.vlanNumber} - ${vlan.name}`,
      },
      tx
    );
    return vlan;
  });
}

export async function updateVlan(
  id: string,
  data: z.infer<typeof vlanUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const vlan = await tx.vlan.update({ where: { id }, data });
    await recordAuditLog(
      {
        actor,
        action: "VLAN_UPDATE",
        module: "IPAM",
        entityId: vlan.id,
        entityLabel: `VLAN ${vlan.vlanNumber} - ${vlan.name}`,
      },
      tx
    );
    return vlan;
  });
}

export async function deleteVlan(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.vlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("VLAN");
    await tx.vlan.delete({ where: { id } });
    await recordAuditLog(
      {
        actor,
        action: "VLAN_DELETE",
        module: "IPAM",
        entityId: id,
        entityLabel: `VLAN ${existing.vlanNumber} - ${existing.name}`,
      },
      tx
    );
  });
}

// ============================================================
// SUBNETS
// ============================================================

export async function listSubnets(siteId?: string) {
  const subnets = await prisma.subnet.findMany({
    where: siteId ? { siteId } : undefined,
    include: {
      site: { select: { id: true, code: true, name: true } },
      vlan: { select: { id: true, vlanNumber: true, name: true } },
      _count: { select: { allocations: true } },
    },
    orderBy: [{ networkStart: "asc" }],
  });

  return subnets.map((s) => {
    const allocatedCount = s._count.allocations;
    const utilizationPct =
      s.usableHosts > 0 ? Math.min(100, Math.round((allocatedCount / s.usableHosts) * 100)) : 0;
    return {
      ...s,
      networkStart: s.networkStart.toString(),
      networkEnd: s.networkEnd.toString(),
      allocatedCount,
      availableCount: Math.max(0, s.usableHosts - allocatedCount),
      utilizationPct,
    };
  });
}

export async function getSubnetDetail(id: string) {
  const subnet = await prisma.subnet.findUnique({
    where: { id },
    include: {
      site: { select: { id: true, code: true, name: true } },
      vlan: { select: { id: true, vlanNumber: true, name: true } },
      allocations: {
        include: {
          asset: { select: { id: true, assetTag: true, name: true, category: true } },
          vm: { select: { id: true, name: true, hostname: true } },
        },
        orderBy: { ipNumeric: "asc" },
      },
    },
  });
  if (!subnet) throw new NotFoundError("Subnet");

  const parsed = parseCidr(subnet.cidr);
  const allocatedCount = subnet.allocations.length;

  return {
    ...subnet,
    networkStart: subnet.networkStart.toString(),
    networkEnd: subnet.networkEnd.toString(),
    cidrInfo: {
      networkAddress: parsed.networkAddress,
      broadcastAddress: parsed.broadcastAddress,
      firstUsable: parsed.firstUsable,
      lastUsable: parsed.lastUsable,
      prefixLength: parsed.prefixLength,
    },
    allocatedCount,
    availableCount: Math.max(0, subnet.usableHosts - allocatedCount),
    utilizationPct:
      subnet.usableHosts > 0 ? Math.min(100, Math.round((allocatedCount / subnet.usableHosts) * 100)) : 0,
    allocations: subnet.allocations.map((a) => ({
      ...a,
      ipNumeric: a.ipNumeric.toString(),
    })),
  };
}

export async function createSubnet(
  data: z.infer<typeof subnetCreateSchema>,
  actor: AuditActorContext
) {
  const cidrInfo = parseCidr(data.cidr);

  if (data.gateway && !isIpInCidr(data.gateway, cidrInfo.normalizedCidr)) {
    throw new ValidationError(
      `Gateway "${data.gateway}" berada di luar subnet ${cidrInfo.normalizedCidr}.`
    );
  }

  return prisma.$transaction(async (tx) => {
    const startDec = new Prisma.Decimal(cidrInfo.networkStart.toString());
    const endDec = new Prisma.Decimal(cidrInfo.networkEnd.toString());

    // Cek overlap CIDR pada site yang sama
    const overlapping = await tx.subnet.findFirst({
      where: {
        siteId: data.siteId ?? null,
        ipVersion: cidrInfo.ipVersion,
        networkStart: { lte: endDec },
        networkEnd: { gte: startDec },
      },
      select: { id: true, cidr: true, name: true },
    });

    if (overlapping) {
      throw new ConflictError(
        "SUBNET_OVERLAP",
        `Subnet ${cidrInfo.normalizedCidr} bertabrakan (overlap) dengan subnet ${overlapping.cidr} (${overlapping.name}).`
      );
    }

    const subnet = await tx.subnet.create({
      data: {
        siteId: data.siteId ?? null,
        vlanId: data.vlanId ?? null,
        cidr: cidrInfo.normalizedCidr,
        ipVersion: cidrInfo.ipVersion,
        networkStart: startDec,
        networkEnd: endDec,
        usableHosts: cidrInfo.usableHosts,
        name: data.name,
        gateway: data.gateway ?? null,
        dnsServers: data.dnsServers ?? null,
        dhcpRange: data.dhcpRange ?? null,
        environment: data.environment,
        description: data.description ?? null,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "SUBNET_CREATE",
        module: "IPAM",
        entityId: subnet.id,
        entityLabel: `${subnet.cidr} (${subnet.name})`,
      },
      tx
    );

    return {
      ...subnet,
      networkStart: subnet.networkStart.toString(),
      networkEnd: subnet.networkEnd.toString(),
    };
  });
}

export async function updateSubnet(
  id: string,
  data: z.infer<typeof subnetUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.subnet.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Subnet");

    if (data.gateway && !isIpInCidr(data.gateway, existing.cidr)) {
      throw new ValidationError(
        `Gateway "${data.gateway}" berada di luar subnet ${existing.cidr}.`
      );
    }

    const { cidr: _ignoredCidr, ...updatable } = data;
    const subnet = await tx.subnet.update({
      where: { id },
      data: updatable,
    });

    await recordAuditLog(
      {
        actor,
        action: "SUBNET_UPDATE",
        module: "IPAM",
        entityId: subnet.id,
        entityLabel: `${subnet.cidr} (${subnet.name})`,
      },
      tx
    );

    return {
      ...subnet,
      networkStart: subnet.networkStart.toString(),
      networkEnd: subnet.networkEnd.toString(),
    };
  });
}

export async function deleteSubnet(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.subnet.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Subnet");
    await tx.subnet.delete({ where: { id } });
    await recordAuditLog(
      {
        actor,
        action: "SUBNET_DELETE",
        module: "IPAM",
        entityId: id,
        entityLabel: `${existing.cidr} (${existing.name})`,
      },
      tx
    );
  });
}

// ============================================================
// IP ALLOCATIONS
// ============================================================

export async function listIpAllocations(filters: {
  subnetId?: string;
  assetId?: string;
  vmId?: string;
  search?: string;
}) {
  const rows = await prisma.ipAllocation.findMany({
    where: {
      ...(filters.subnetId ? { subnetId: filters.subnetId } : {}),
      ...(filters.assetId ? { assetId: filters.assetId } : {}),
      ...(filters.vmId ? { vmId: filters.vmId } : {}),
      ...(filters.search
        ? {
            OR: [
              { ipAddress: { contains: filters.search, mode: "insensitive" } },
              { dnsName: { contains: filters.search, mode: "insensitive" } },
              { description: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      subnet: { select: { id: true, cidr: true, name: true } },
      asset: { select: { id: true, assetTag: true, name: true, category: true } },
      vm: { select: { id: true, name: true, hostname: true } },
    },
    orderBy: [{ ipNumeric: "asc" }],
    take: 500,
  });

  return rows.map((r) => ({ ...r, ipNumeric: r.ipNumeric.toString() }));
}

export async function createIpAllocation(
  data: z.infer<typeof ipAllocationCreateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const subnet = await tx.subnet.findUnique({ where: { id: data.subnetId } });
    if (!subnet) throw new NotFoundError("Subnet");

    const parsedIp = ipToBigInt(data.ipAddress);
    if (!isIpInCidr(parsedIp.normalized, subnet.cidr)) {
      throw new ValidationError(
        `IP ${parsedIp.normalized} tidak berada dalam rentang subnet ${subnet.cidr}.`
      );
    }

    const existingIp = await tx.ipAllocation.findUnique({
      where: {
        subnetId_ipAddress: {
          subnetId: subnet.id,
          ipAddress: parsedIp.normalized,
        },
      },
      include: {
        asset: { select: { name: true } },
        vm: { select: { name: true } },
      },
    });

    if (existingIp) {
      const owner = existingIp.asset?.name || existingIp.vm?.name || existingIp.dnsName || "alokasi lain";
      throw new ConflictError(
        "IP_CONFLICT",
        `IP ${parsedIp.normalized} sudah dialokasikan di subnet ${subnet.cidr} (${owner}).`
      );
    }

    const alloc = await tx.ipAllocation.create({
      data: {
        subnetId: subnet.id,
        ipAddress: parsedIp.normalized,
        ipNumeric: new Prisma.Decimal(parsedIp.value.toString()),
        status: data.status,
        role: data.role,
        interfaceName: data.interfaceName ?? null,
        dnsName: data.dnsName ?? null,
        macAddress: data.macAddress ?? null,
        description: data.description ?? null,
        assetId: data.assetId ?? null,
        vmId: data.vmId ?? null,
      },
      include: {
        asset: { select: { id: true, assetTag: true, name: true } },
        vm: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "IP_ALLOCATE",
        module: "IPAM",
        entityId: alloc.id,
        entityLabel: `${alloc.ipAddress} (${subnet.cidr})`,
        metadata: { role: alloc.role, status: alloc.status },
      },
      tx
    );

    return { ...alloc, ipNumeric: alloc.ipNumeric.toString() };
  });
}

export async function updateIpAllocation(
  id: string,
  data: z.infer<typeof ipAllocationUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.ipAllocation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Alokasi IP");

    const updated = await tx.ipAllocation.update({
      where: { id },
      data,
    });

    await recordAuditLog(
      {
        actor,
        action: "IP_UPDATE",
        module: "IPAM",
        entityId: updated.id,
        entityLabel: updated.ipAddress,
      },
      tx
    );

    return { ...updated, ipNumeric: updated.ipNumeric.toString() };
  });
}

export async function deleteIpAllocation(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.ipAllocation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Alokasi IP");

    await tx.ipAllocation.delete({ where: { id } });
    await recordAuditLog(
      {
        actor,
        action: "IP_RELEASE",
        module: "IPAM",
        entityId: id,
        entityLabel: existing.ipAddress,
      },
      tx
    );
  });
}
