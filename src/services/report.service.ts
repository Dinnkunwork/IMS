import crypto from "node:crypto";
import {
  AssetCategory,
  AssetStatus,
  EnvironmentType,
  ReportFormat,
  ReportType,
  type Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { CATEGORY_LABELS, COMPONENT_CATEGORIES } from "@/lib/assets/tags";
import { buildMultiSheetExcelBuffer } from "@/lib/reports/excel-builder";
import { buildFormalPdfBuffer } from "@/lib/reports/pdf-builder";
import {
  DEFAULT_BRANDING,
  type CompanyBrandingConfig,
  type GenerateReportInput,
  type ReportDocumentData,
} from "@/lib/reports/types";
import { storageService } from "@/lib/storage/minio";
import {
  ForbiddenError,
  formatDateId,
  formatDateTimeId,
  NotFoundError,
  ValidationError,
} from "@/lib/utils";

export const SENSITIVE_REPORT_TYPES: ReportType[] = [
  ReportType.FIREWALL_AUDIT,
  ReportType.EXPIRY_COMPLIANCE,
];

export function isSensitiveReportType(reportType: ReportType): boolean {
  return SENSITIVE_REPORT_TYPES.includes(reportType);
}

export async function getCompanyBranding(): Promise<CompanyBrandingConfig> {
  const setting = await prisma.systemSetting.findUnique({
    where: { key: "company_branding" },
  });
  if (!setting || typeof setting.value !== "object" || !setting.value) {
    return DEFAULT_BRANDING;
  }
  const val = setting.value as Partial<CompanyBrandingConfig>;
  return {
    companyName: val.companyName || DEFAULT_BRANDING.companyName,
    divisionName: val.divisionName || DEFAULT_BRANDING.divisionName,
    address: val.address || DEFAULT_BRANDING.address,
    logoObjectKey: val.logoObjectKey ?? null,
    signers: {
      preparedBy: val.signers?.preparedBy || DEFAULT_BRANDING.signers.preparedBy,
      reviewedBy: val.signers?.reviewedBy || DEFAULT_BRANDING.signers.reviewedBy,
      approvedBy: val.signers?.approvedBy || DEFAULT_BRANDING.signers.approvedBy,
    },
  };
}

function makeDocNumber(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const seq = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `IMS-RPT-${ymd}-${seq}`;
}

async function buildReportData(
  input: GenerateReportInput,
  generatedBy: string,
  options?: { includeUnpublishedRunbooks?: boolean }
): Promise<ReportDocumentData> {
  const branding = await getCompanyBranding();
  const docNumber = makeDocNumber();
  const generatedAt = formatDateTimeId(new Date());

  const filterParts = [
    input.siteId ? `Site: ${input.siteId}` : null,
    input.category ? `Kategori: ${input.category}` : null,
    input.status ? `Status: ${input.status}` : null,
    input.environment ? `Env: ${input.environment}` : null,
  ].filter(Boolean);
  const filtersSummary = filterParts.length > 0 ? filterParts.join(", ") : "Semua Data";

  switch (input.reportType) {
    case ReportType.ASSET_INVENTORY: {
      const assets = await prisma.asset.findMany({
        where: {
          deletedAt: null,
          ...(input.siteId ? { siteId: input.siteId } : {}),
          ...(input.category ? { category: input.category as AssetCategory } : {}),
          ...(input.status ? { status: input.status as AssetStatus } : {}),
          ...(input.environment ? { environment: input.environment as EnvironmentType } : {}),
        },
        include: {
          site: { select: { code: true } },
          rack: { select: { code: true } },
          ipAllocations: { select: { ipAddress: true }, take: 2 },
        },
        orderBy: [{ category: "asc" }, { assetTag: "asc" }],
      });
      const licenses = await prisma.infraLicense.findMany({
        include: { asset: { select: { assetTag: true, name: true } } },
        orderBy: { expiryDate: "asc" },
      });

      const activeCount = assets.filter((a) => a.status === AssetStatus.ACTIVE).length;

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Rekapitulasi Aset Infrastruktur TI",
        subtitle: "Inventaris Perangkat Fisik & Lisensi Infrastruktur",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Total Aset", value: String(assets.length) },
          { label: "Status Active", value: String(activeCount) },
          { label: "Total Lisensi", value: String(licenses.length) },
        ],
        sections: [
          {
            title: "1. Daftar Aset Infrastruktur",
            sheetName: "Aset Infrastruktur",
            columns: [
              { header: "Asset Tag", widthPct: 12 },
              { header: "Nama Perangkat", widthPct: 18 },
              { header: "Kategori", widthPct: 12 },
              { header: "Vendor / Model", widthPct: 16 },
              { header: "Serial Number", widthPct: 12 },
              { header: "Site / Rack", widthPct: 10 },
              { header: "IP Utama", widthPct: 10 },
              { header: "Status", widthPct: 10 },
            ],
            rows: assets.map((a) => [
              a.assetTag,
              a.name,
              a.category,
              [a.vendor, a.model].filter(Boolean).join(" ") || "—",
              a.serialNumber || "—",
              [a.site?.code, a.rack?.code].filter(Boolean).join("/") || "—",
              a.ipAllocations.map((i) => i.ipAddress).join(", ") || "—",
              a.status,
            ]),
          },
          {
            title: "2. Lisensi & Kontrak Support Infrastruktur",
            sheetName: "Lisensi Infra",
            columns: [
              { header: "Nama Lisensi", widthPct: 26 },
              { header: "Vendor", widthPct: 16 },
              { header: "Tipe", widthPct: 14 },
              { header: "Qty", widthPct: 8 },
              { header: "Aset Terkait", widthPct: 20 },
              { header: "Kadaluarsa", widthPct: 16 },
            ],
            rows: licenses.map((l) => [
              l.name,
              l.vendor,
              l.licenseType || "—",
              String(l.quantity),
              l.asset ? `${l.asset.assetTag} (${l.asset.name})` : "—",
              formatDateId(l.expiryDate),
            ]),
          },
        ],
      };
    }

    case ReportType.SERVER_VM_CAPACITY: {
      const hosts = await prisma.asset.findMany({
        where: {
          deletedAt: null,
          category: AssetCategory.PHYSICAL_SERVER,
          ...(input.siteId ? { siteId: input.siteId } : {}),
        },
        include: {
          site: { select: { code: true } },
          physicalServer: true,
          hostedVms: {
            where: { deletedAt: null },
            include: { ipAllocations: { select: { ipAddress: true }, take: 2 } },
          },
        },
        orderBy: { name: "asc" },
      });

      const vms = await prisma.virtualMachine.findMany({
        where: {
          deletedAt: null,
          ...(input.environment ? { environment: input.environment as EnvironmentType } : {}),
        },
        include: {
          hostAsset: { select: { assetTag: true, name: true } },
          ipAllocations: { select: { ipAddress: true }, take: 2 },
        },
        orderBy: { name: "asc" },
      });

      const totalCores = hosts.reduce((s, h) => s + (h.physicalServer?.cpuCoresTotal ?? 0), 0);
      const totalVcpu = vms.reduce((s, v) => s + v.vcpu, 0);
      const totalHostRam = hosts.reduce((s, h) => s + (h.physicalServer?.ramTotalGb ?? 0), 0);
      const totalVmRam = vms.reduce((s, v) => s + v.ramGb, 0);

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Kapasitas Physical Server & VM",
        subtitle: "Perbandingan Kapasitas Host terhadap Alokasi VM",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Physical Hosts", value: String(hosts.length) },
          { label: "Total VM", value: String(vms.length) },
          { label: "vCPU / Core", value: `${totalVcpu} / ${totalCores}` },
          { label: "RAM VM / Host", value: `${totalVmRam} / ${totalHostRam} GB` },
        ],
        sections: [
          {
            title: "1. Ringkasan Kapasitas Physical Host",
            sheetName: "Kapasitas Host",
            columns: [
              { header: "Host", widthPct: 20 },
              { header: "Site", widthPct: 10 },
              { header: "Hypervisor", widthPct: 16 },
              { header: "Core / vCPU", widthPct: 14 },
              { header: "RAM Host / VM", widthPct: 16 },
              { header: "Disk Host / VM", widthPct: 16 },
              { header: "Jml VM", widthPct: 8 },
            ],
            rows: hosts.map((h) => {
              const vmCpu = h.hostedVms.reduce((s, v) => s + v.vcpu, 0);
              const vmRam = h.hostedVms.reduce((s, v) => s + v.ramGb, 0);
              const vmDisk = h.hostedVms.reduce((s, v) => s + v.diskGb, 0);
              return [
                `${h.assetTag} — ${h.name}`,
                h.site?.code || "—",
                h.physicalServer?.hypervisorType || "Baremetal",
                `${h.physicalServer?.cpuCoresTotal ?? 0}C / ${vmCpu}v`,
                `${h.physicalServer?.ramTotalGb ?? 0}GB / ${vmRam}GB`,
                `${h.physicalServer?.storageTotalGb ?? 0}GB / ${vmDisk}GB`,
                String(h.hostedVms.length),
              ];
            }),
          },
          {
            title: "2. Daftar Virtual Machine",
            sheetName: "Daftar VM",
            columns: [
              { header: "Nama VM", widthPct: 18 },
              { header: "Host", widthPct: 16 },
              { header: "OS", widthPct: 16 },
              { header: "Resource", widthPct: 16 },
              { header: "IP Address", widthPct: 14 },
              { header: "Env", widthPct: 10 },
              { header: "Status", widthPct: 10 },
            ],
            rows: vms.map((v) => [
              v.name,
              v.hostAsset?.name || "—",
              [v.osName, v.osVersion].filter(Boolean).join(" ") || "—",
              `${v.vcpu}vCPU / ${v.ramGb}GB / ${v.diskGb}GB`,
              v.ipAllocations.map((i) => i.ipAddress).join(", ") || "—",
              v.environment,
              v.status,
            ]),
          },
        ],
      };
    }

    case ReportType.IPAM_ALLOCATION: {
      const subnets = await prisma.subnet.findMany({
        where: { ...(input.siteId ? { siteId: input.siteId } : {}) },
        include: {
          site: { select: { code: true } },
          vlan: { select: { vlanNumber: true, name: true } },
          _count: { select: { allocations: true } },
        },
        orderBy: { networkStart: "asc" },
      });

      const allocations = await prisma.ipAllocation.findMany({
        where: { ...(input.siteId ? { subnet: { siteId: input.siteId } } : {}) },
        include: {
          subnet: { select: { cidr: true } },
          asset: { select: { assetTag: true, name: true } },
          vm: { select: { name: true } },
        },
        orderBy: [{ subnet: { networkStart: "asc" } }, { ipNumeric: "asc" }],
        take: 1500,
      });

      const totalUsable = subnets.reduce((s, n) => s + n.usableHosts, 0);

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Alokasi IP & Utilisasi Subnet (IPAM)",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Total Subnet", value: String(subnets.length) },
          { label: "IP Teralokasi", value: String(allocations.length) },
          { label: "Total Usable IP", value: String(totalUsable) },
        ],
        sections: [
          {
            title: "1. Ringkasan Subnet & VLAN",
            sheetName: "Subnets",
            columns: [
              { header: "CIDR", widthPct: 18 },
              { header: "Nama Subnet", widthPct: 22 },
              { header: "VLAN", widthPct: 12 },
              { header: "Gateway", widthPct: 14 },
              { header: "Terpakai / Usable", widthPct: 18 },
              { header: "Utilisasi", widthPct: 16 },
            ],
            rows: subnets.map((s) => {
              const pct =
                s.usableHosts > 0 ? Math.round((s._count.allocations / s.usableHosts) * 100) : 0;
              return [
                s.cidr,
                s.name,
                s.vlan ? `VLAN ${s.vlan.vlanNumber}` : "—",
                s.gateway || "—",
                `${s._count.allocations} / ${s.usableHosts}`,
                `${pct}%`,
              ];
            }),
          },
          {
            title: "2. Detail Alokasi IP",
            sheetName: "Alokasi IP",
            columns: [
              { header: "IP Address", widthPct: 16 },
              { header: "Subnet", widthPct: 16 },
              { header: "Status", widthPct: 12 },
              { header: "Role", widthPct: 14 },
              { header: "Pemilik (Aset/VM)", widthPct: 24 },
              { header: "DNS / Interface", widthPct: 18 },
            ],
            rows: allocations.map((a) => [
              a.ipAddress,
              a.subnet.cidr,
              a.status,
              a.role,
              a.asset ? `${a.asset.assetTag} — ${a.asset.name}` : a.vm ? `VM: ${a.vm.name}` : "—",
              [a.dnsName, a.interfaceName].filter(Boolean).join(" / ") || "—",
            ]),
          },
        ],
      };
    }

    case ReportType.FIREWALL_AUDIT: {
      const firewalls = await prisma.firewallDetail.findMany({
        where: { asset: { deletedAt: null } },
        include: {
          asset: { select: { assetTag: true, name: true, model: true, firmwareVersion: true } },
          rules: { orderBy: [{ sequence: "asc" }] },
          vpnTunnels: true,
        },
      });

      const allRules = firewalls.flatMap((fw) =>
        fw.rules.map((r) => ({ ...r, fwName: fw.asset.name }))
      );
      const riskyCount = allRules.filter(
        (r) =>
          r.isEnabled &&
          r.action === "ALLOW" &&
          /^(any|all|0\.0\.0\.0\/0)$/i.test(r.sourceAddress.trim()) &&
          /^(any|all|0\.0\.0\.0\/0)$/i.test(r.destAddress.trim())
      ).length;
      const noTicketCount = allRules.filter((r) => r.isEnabled && !r.ticketNumber).length;

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Audit Policy & Konfigurasi Firewall",
        subtitle: "Evaluasi Risiko Rule (ANY→ANY), Kelengkapan Ticket & VPN Tunnels",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Unit Firewall", value: String(firewalls.length) },
          { label: "Total Rules", value: String(allRules.length) },
          { label: "Risiko ANY→ANY", value: String(riskyCount) },
          { label: "Tanpa Ticket", value: String(noTicketCount) },
        ],
        sections: [
          {
            title: "1. Daftar Firewall Policy / Rules",
            sheetName: "Firewall Rules",
            columns: [
              { header: "Firewall", widthPct: 14 },
              { header: "Nama Rule", widthPct: 16 },
              { header: "Source", widthPct: 16 },
              { header: "Destination", widthPct: 16 },
              { header: "Service", widthPct: 12 },
              { header: "Action", widthPct: 8 },
              { header: "Ticket", widthPct: 10 },
              { header: "Status", widthPct: 8 },
            ],
            rows: allRules.map((r) => [
              r.fwName,
              r.name,
              r.sourceAddress,
              r.destAddress,
              r.servicePort,
              r.action,
              r.ticketNumber || "TANPA TICKET",
              r.isEnabled ? "ENABLED" : "DISABLED",
            ]),
          },
          {
            title: "2. Daftar VPN Tunnels",
            sheetName: "VPN Tunnels",
            columns: [
              { header: "Firewall", widthPct: 18 },
              { header: "Tunnel", widthPct: 18 },
              { header: "Tipe", widthPct: 12 },
              { header: "Remote GW", widthPct: 16 },
              { header: "Subnets", widthPct: 24 },
              { header: "Status", widthPct: 12 },
            ],
            rows: firewalls.flatMap((fw) =>
              fw.vpnTunnels.map((v) => [
                fw.asset.name,
                v.name,
                v.vpnType,
                v.remoteGateway || "—",
                `${v.localSubnets || "—"} <-> ${v.remoteSubnets || "—"}`,
                v.status,
              ])
            ),
          },
        ],
      };
    }

    case ReportType.EXPIRY_COMPLIANCE: {
      const days = input.expiryDays ?? 90;
      const horizon = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

      const [assets, licenses, creds, runbooks] = await Promise.all([
        prisma.asset.findMany({
          where: {
            deletedAt: null,
            OR: [{ warrantyExpiry: { lte: horizon } }, { eolDate: { lte: horizon } }],
          },
          orderBy: { warrantyExpiry: "asc" },
        }),
        prisma.infraLicense.findMany({
          where: { expiryDate: { lte: horizon } },
          orderBy: { expiryDate: "asc" },
        }),
        prisma.credential.findMany({
          where: {
            deletedAt: null,
            OR: [{ nextRotationAt: { lte: horizon } }, { expiresAt: { lte: horizon } }],
          },
          select: {
            title: true,
            type: true,
            environment: true,
            nextRotationAt: true,
            expiresAt: true,
          },
          orderBy: { nextRotationAt: "asc" },
        }),
        prisma.runbook.findMany({
          where: {
            deletedAt: null,
            OR: [{ status: "NEEDS_REVIEW" }, { nextReviewAt: { lte: horizon } }],
          },
          select: { title: true, category: true, status: true, nextReviewAt: true },
          orderBy: { nextReviewAt: "asc" },
        }),
      ]);

      return {
        docNumber,
        reportType: input.reportType,
        title: `Laporan Expiry & Compliance (Horizon ≤ ${days} Hari)`,
        subtitle: "Garansi/EOL Aset, Lisensi, Rotasi Kredensial (Metadata), dan Review Runbook",
        generatedAt,
        generatedBy,
        filtersSummary: `Horizon ${days} hari ke depan`,
        branding,
        kpis: [
          { label: "Aset Garansi/EOL", value: String(assets.length) },
          { label: "Lisensi Expiring", value: String(licenses.length) },
          { label: "Kredensial Rotasi", value: String(creds.length) },
          { label: "Runbook Review", value: String(runbooks.length) },
        ],
        sections: [
          {
            title: "1. Aset Mendekati Garansi / EOL",
            sheetName: "Garansi & EOL",
            columns: [
              { header: "Asset Tag", widthPct: 16 },
              { header: "Nama Aset", widthPct: 26 },
              { header: "Kategori", widthPct: 16 },
              { header: "Garansi", widthPct: 14 },
              { header: "EOL Date", widthPct: 14 },
              { header: "PIC", widthPct: 14 },
            ],
            rows: assets.map((a) => [
              a.assetTag,
              a.name,
              a.category,
              formatDateId(a.warrantyExpiry),
              formatDateId(a.eolDate),
              a.picName || "—",
            ]),
          },
          {
            title: "2. Lisensi Mendekati Kadaluarsa",
            sheetName: "Lisensi Expiring",
            columns: [
              { header: "Lisensi", widthPct: 35 },
              { header: "Vendor", widthPct: 25 },
              { header: "Qty", widthPct: 15 },
              { header: "Kadaluarsa", widthPct: 25 },
            ],
            rows: licenses.map((l) => [
              l.name,
              l.vendor,
              String(l.quantity),
              formatDateId(l.expiryDate),
            ]),
          },
          {
            title: "3. Kredensial Perlu Rotasi (Metadata Saja — Tanpa Secret)",
            sheetName: "Rotasi Kredensial",
            columns: [
              { header: "Judul Kredensial", widthPct: 32 },
              { header: "Tipe", widthPct: 20 },
              { header: "Env", widthPct: 16 },
              { header: "Jadwal Rotasi", widthPct: 16 },
              { header: "Expiry", widthPct: 16 },
            ],
            rows: creds.map((c) => [
              c.title,
              c.type,
              c.environment,
              formatDateId(c.nextRotationAt),
              formatDateId(c.expiresAt),
            ]),
          },
          {
            title: "4. Runbook Perlu Review",
            sheetName: "Review Runbook",
            columns: [
              { header: "Judul Runbook", widthPct: 40 },
              { header: "Kategori", widthPct: 22 },
              { header: "Status", widthPct: 18 },
              { header: "Jadwal Review", widthPct: 20 },
            ],
            rows: runbooks.map((r) => [
              r.title,
              r.category,
              r.status,
              formatDateId(r.nextReviewAt),
            ]),
          },
        ],
      };
    }

    case ReportType.RUNBOOK_EXPORT: {
      if (!input.runbookId) {
        throw new ValidationError("Pilih Runbook yang ingin diekspor ke PDF.");
      }
      const rb = await prisma.runbook.findFirst({
        where: {
          id: input.runbookId,
          deletedAt: null,
          ...(options?.includeUnpublishedRunbooks ? {} : { status: "PUBLISHED" }),
        },
        include: {
          links: {
            include: {
              asset: { select: { assetTag: true, name: true } },
              vm: { select: { name: true } },
              application: { select: { code: true, name: true } },
            },
          },
        },
      });
      if (!rb) throw new NotFoundError("Runbook");

      return {
        docNumber,
        reportType: input.reportType,
        title: rb.title,
        subtitle: `Runbook SOP • Kategori: ${rb.category} • Versi v${rb.currentVersion} • Status: ${rb.status}`,
        generatedAt,
        generatedBy,
        filtersSummary: `Slug: ${rb.slug}`,
        branding,
        kpis: [
          { label: "Versi", value: `v${rb.currentVersion}` },
          { label: "Status", value: rb.status },
          { label: "Jadwal Review", value: formatDateId(rb.nextReviewAt) },
        ],
        sections:
          rb.links.length > 0
            ? [
                {
                  title: "Aset / VM / Aplikasi Terkait",
                  sheetName: "Relasi",
                  columns: [
                    { header: "Tipe", widthPct: 25 },
                    { header: "Target", widthPct: 75 },
                  ],
                  rows: rb.links.map((l) =>
                    l.asset
                      ? ["Aset Fisik", `${l.asset.assetTag} — ${l.asset.name}`]
                      : l.vm
                        ? ["VM Server", l.vm.name]
                        : ["Aplikasi", `${l.application?.code} — ${l.application?.name}`]
                  ),
                },
              ]
            : [],
        markdownContent: rb.contentMarkdown,
      };
    }

    case ReportType.ASSET_COMPONENTS: {
      const components = await prisma.asset.findMany({
        where: {
          deletedAt: null,
          category: { in: [...COMPONENT_CATEGORIES] },
          ...(input.siteId ? { siteId: input.siteId } : {}),
          ...(input.status ? { status: input.status as AssetStatus } : {}),
          ...(input.environment ? { environment: input.environment as EnvironmentType } : {}),
        },
        include: {
          parentAsset: { select: { assetTag: true, name: true } },
          site: { select: { code: true } },
          rack: { select: { code: true } },
        },
        orderBy: [{ category: "asc" }, { assetTag: "asc" }],
      });

      const installed = components.filter((c) => Boolean(c.parentAsset));
      const spare = components.filter((c) => !c.parentAsset);
      const ramCount = components.filter((c) => c.category === AssetCategory.COMPONENT_RAM).length;
      const storageCount = components.filter(
        (c) => c.category === AssetCategory.COMPONENT_STORAGE
      ).length;

      const formatSpec = (spec: unknown): string => {
        if (!spec || typeof spec !== "object") return "—";
        const obj = spec as Record<string, unknown>;
        return (
          [obj.capacity, obj.specType, obj.speed, obj.interface, obj.formFactor]
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .join(" • ") || "—"
        );
      };

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Inventaris Komponen Hardware & Spare Parts",
        subtitle: "RAM, SSD/NVMe, HDD, NIC/SFP+, PSU, dan CPU (Terpasang & Stok Spare)",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Total Komponen", value: String(components.length) },
          { label: "Terpasang di Device", value: String(installed.length) },
          { label: "Spare / Stok", value: String(spare.length) },
          { label: "RAM / Storage", value: `${ramCount} / ${storageCount}` },
        ],
        sections: [
          {
            title: "1. Komponen Terpasang pada Perangkat",
            sheetName: "Komponen Terpasang",
            columns: [
              { header: "Asset Tag", widthPct: 14 },
              { header: "Nama Komponen", widthPct: 18 },
              { header: "Kategori", widthPct: 13 },
              { header: "Spesifikasi", widthPct: 18 },
              { header: "Serial Number", widthPct: 12 },
              { header: "Terpasang di", widthPct: 15 },
              { header: "Status", widthPct: 10 },
            ],
            rows: installed.map((c) => [
              c.assetTag,
              c.name,
              CATEGORY_LABELS[c.category] ?? c.category,
              formatSpec(c.componentSpec),
              c.serialNumber || "—",
              c.parentAsset ? `${c.parentAsset.assetTag} (${c.parentAsset.name})` : "—",
              c.status,
            ]),
          },
          {
            title: "2. Komponen Spare / Stok Gudang",
            sheetName: "Spare Parts",
            columns: [
              { header: "Asset Tag", widthPct: 14 },
              { header: "Nama Komponen", widthPct: 20 },
              { header: "Kategori", widthPct: 14 },
              { header: "Spesifikasi", widthPct: 18 },
              { header: "Serial Number", widthPct: 12 },
              { header: "Site / Lokasi", widthPct: 12 },
              { header: "Status", widthPct: 10 },
            ],
            rows: spare.map((c) => [
              c.assetTag,
              c.name,
              CATEGORY_LABELS[c.category] ?? c.category,
              formatSpec(c.componentSpec),
              c.serialNumber || "—",
              [c.site?.code, c.rack?.code].filter(Boolean).join("/") || "—",
              c.status,
            ]),
          },
        ],
      };
    }

    case ReportType.SOFTWARE_LICENSES: {
      const licenses = await prisma.infraLicense.findMany({
        include: {
          asset: { select: { assetTag: true, name: true } },
        },
        orderBy: [{ expiryDate: "asc" }, { name: "asc" }],
      });

      const now = new Date();
      const soon = new Date(now.getTime() + 60 * 24 * 3600 * 1000);
      const expiringSoon = licenses.filter(
        (l) => l.expiryDate && l.expiryDate <= soon
      ).length;
      const totalSeats = licenses.reduce((s, l) => s + l.quantity, 0);
      const totalUsed = licenses.reduce((s, l) => s + (l.seatsUsed ?? 0), 0);

      return {
        docNumber,
        reportType: input.reportType,
        title: "Laporan Inventaris Software & Lisensi Infrastruktur",
        subtitle: "Rekapitulasi Lisensi OS, Hypervisor, Database, Security, dan Aplikasi",
        generatedAt,
        generatedBy,
        filtersSummary,
        branding,
        kpis: [
          { label: "Total Lisensi", value: String(licenses.length) },
          { label: "Total Kursi / Qty", value: String(totalSeats) },
          { label: "Kursi Terpakai", value: String(totalUsed) },
          { label: "Expiry <= 60 Hari", value: String(expiringSoon) },
        ],
        sections: [
          {
            title: "1. Daftar Software & Lisensi Infrastruktur",
            sheetName: "Software & Lisensi",
            columns: [
              { header: "Nama Software / Lisensi", widthPct: 22 },
              { header: "Kategori", widthPct: 12 },
              { header: "Versi", widthPct: 10 },
              { header: "Vendor", widthPct: 14 },
              { header: "Terpakai / Qty", widthPct: 12 },
              { header: "Aset Terkait", widthPct: 18 },
              { header: "Kadaluarsa", widthPct: 12 },
            ],
            rows: licenses.map((l) => [
              l.name,
              l.category || l.licenseType || "—",
              l.version || "—",
              l.vendor,
              `${l.seatsUsed ?? 0} / ${l.quantity}`,
              l.asset ? `${l.asset.assetTag} (${l.asset.name})` : "—",
              formatDateId(l.expiryDate),
            ]),
          },
        ],
      };
    }
  }
}

export async function generateAndArchiveReport(
  input: GenerateReportInput,
  actor: AuditActorContext,
  options?: { includeUnpublishedRunbooks?: boolean }
) {
  if (!actor.actorId) throw new ValidationError("Actor user ID diperlukan.");

  const data = await buildReportData(input, actor.actorEmail, options);
  const format =
    input.reportType === ReportType.RUNBOOK_EXPORT ? ReportFormat.PDF : input.format;

  const buffer =
    format === ReportFormat.PDF
      ? await buildFormalPdfBuffer(data)
      : await buildMultiSheetExcelBuffer(data);

  const now = new Date();
  const ext = format === ReportFormat.PDF ? "pdf" : "xlsx";
  const mimeType =
    format === ReportFormat.PDF
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  const objectKey = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${data.docNumber}.${ext}`;

  await storageService.putObject({
    category: "reports",
    objectKey,
    body: buffer,
    contentType: mimeType,
  });

  const history = await prisma.$transaction(async (tx) => {
    const rec = await tx.reportHistory.create({
      data: {
        reportType: input.reportType,
        format,
        title: `${data.docNumber} — ${data.title}`,
        filtersApplied: input as unknown as Prisma.InputJsonValue,
        objectKey,
        fileSizeBytes: buffer.length,
        generatedById: actor.actorId!,
      },
      include: {
        generatedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "REPORT_GENERATED",
        module: "REPORT",
        entityId: rec.id,
        entityLabel: rec.title,
        metadata: { reportType: input.reportType, format, sizeBytes: buffer.length },
      },
      tx
    );

    return rec;
  });

  return { history, buffer, fileName: `${data.docNumber}.${ext}`, mimeType };
}

export async function listReportHistory(options?: { canReadAll?: boolean }) {
  const canReadAll = options?.canReadAll ?? false;
  return prisma.reportHistory.findMany({
    where: canReadAll ? {} : { reportType: { notIn: SENSITIVE_REPORT_TYPES } },
    include: {
      generatedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function downloadArchivedReport(
  id: string,
  options?: { canReadAll?: boolean }
) {
  const rec = await prisma.reportHistory.findUnique({ where: { id } });
  if (!rec) throw new NotFoundError("Arsip Report");
  if (!options?.canReadAll && isSensitiveReportType(rec.reportType)) {
    throw new ForbiddenError(
      "Role Anda tidak memiliki izin untuk mengunduh arsip report audit sensitif."
    );
  }
  const buffer = await storageService.getObjectBuffer("reports", rec.objectKey);
  const ext = rec.format === ReportFormat.PDF ? "pdf" : "xlsx";
  const mimeType =
    rec.format === ReportFormat.PDF
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return {
    record: rec,
    buffer,
    fileName: `${rec.objectKey.split("/").pop() || `report.${ext}`}`,
    mimeType,
  };
}
