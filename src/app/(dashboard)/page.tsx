import Link from "next/link";
import {
  AlertTriangle,
  AppWindow,
  Cpu,
  FileBarChart2,
  FileKey2,
  HardDrive,
  KeyRound,
  Network,
  QrCode,
  Server,
  Settings,
} from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { getDashboardSummary } from "@/services/cmdb.service";
import { formatDateId, formatDateTimeId } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireSession();
  const summary = await getDashboardSummary({
    userId: ctx.user.id,
    role: ctx.user.role,
  });
  const { kpi, assetDistribution, alerts, recentLogs, canViewAuditLogs } = summary;

  const kpiCards = [
    { label: "Device Fisik", value: kpi.totalPhysicalDevices, icon: Server, href: "/assets" },
    {
      label: "Komponen (RAM/SSD/PSU)",
      value: kpi.totalComponents,
      icon: Cpu,
      href: "/assets?tab=components",
    },
    {
      label: "Software & Lisensi",
      value: kpi.totalLicenses,
      icon: FileKey2,
      href: "/assets?tab=licenses",
    },
    { label: "Aplikasi & Service", value: kpi.totalApplications, icon: AppWindow, href: "/applications" },
    {
      label: "IP Teralokasi",
      value: `${kpi.totalAllocatedIps} IP`,
      icon: Network,
      href: "/ipam",
    },
    kpi.canReadVaultMeta
      ? {
          label: "Credential Vault",
          value: kpi.totalCredentials,
          icon: KeyRound,
          href: "/vault",
        }
      : {
          label: "Site / Rack",
          value: `${kpi.totalSites} / ${kpi.totalRacks}`,
          icon: HardDrive,
          href: "/sites",
        },
  ];

  const categoryRows = [
    { label: "Physical Server", count: kpi.physicalServers, href: "/assets" },
    { label: "Firewall & Network (Switch/Router/AP)", count: kpi.firewalls + kpi.networkDevices, href: "/firewalls" },
    { label: "Storage (SAN/NAS) & UPS", count: kpi.storageAndUps, href: "/assets" },
    { label: "Komponen RAM", count: kpi.ramModules, href: "/assets?tab=components" },
    { label: "Komponen SSD / NVMe / HDD", count: kpi.storageDrives, href: "/assets?tab=components" },
    { label: "Komponen Lain (NIC / PSU / CPU)", count: kpi.otherComponents, href: "/assets?tab=components" },
  ];

  const statusItems: Array<{
    label: string;
    count: number;
    tone: "green" | "neutral" | "amber" | "blue" | "red";
  }> = [
    { label: "Active", count: assetDistribution.byStatus.ACTIVE, tone: "green" },
    { label: "Spare / Gudang", count: assetDistribution.byStatus.SPARE, tone: "neutral" },
    { label: "Maintenance", count: assetDistribution.byStatus.MAINTENANCE, tone: "amber" },
    { label: "Staging", count: assetDistribution.byStatus.STAGING, tone: "blue" },
    { label: "Decommissioned", count: assetDistribution.byStatus.DECOMMISSIONED, tone: "red" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard Manajemen Aset Infrastruktur
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pusat kendali inventaris device fisik, komponen RAM/SSD/PSU, software &amp; lisensi, aplikasi, IPAM, kredensial, dan label QR/Barcode.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/scan"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Scan QR / Barcode
          </Link>
          <Link
            href="/reports"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" /> Report Aset
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} href={card.href}>
              <Card className="p-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-medium">{card.label}</span>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {card.value}
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Ringkasan Inventaris & Status Aset (Asset-Centric) */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inventaris Aset &amp; Komponen Infrastruktur
            </h2>
            <Badge tone="neutral">
              {kpi.totalAssets} Total Aset • {kpi.totalSites} Site / {kpi.totalRacks} Rack
            </Badge>
          </div>

          <div className="flex flex-wrap gap-2">
            {statusItems.map((st) => (
              <Badge key={st.label} tone={st.tone}>
                {st.label}: {st.count}
              </Badge>
            ))}
          </div>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {categoryRows.map((row) => (
              <Link
                key={row.label}
                href={row.href}
                className="flex items-center justify-between px-3.5 py-2.5 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <span className="font-medium text-slate-700 dark:text-slate-300">{row.label}</span>
                <span className="font-mono-code font-bold text-slate-900 dark:text-slate-100">
                  {row.count}
                </span>
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Atur Prefix Tag &amp; Password Label
            </Link>
            <Link
              href="/assets"
              className="font-medium text-slate-900 hover:underline dark:text-slate-100"
            >
              Kelola Semua Aset →
            </Link>
          </div>
        </Card>

        {/* Panel Alerts */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Pengingat &amp; Peringatan (≤ 60 Hari)
            </h2>
          </div>

          {alerts.expiringAssets.length === 0 &&
          alerts.expiringLicenses.length === 0 &&
          alerts.highUtilSubnets.length === 0 &&
          alerts.credentialsDueRotation.length === 0 &&
          alerts.runbooksDueReview.length === 0 ? (
            <p className="rounded-md bg-emerald-50 p-4 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              Tidak ada aset/lisensi mendekati expiry, kredensial perlu rotasi, runbook perlu review, atau subnet ≥ 80%.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {alerts.highUtilSubnets.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/30"
                >
                  <div>
                    <span className="font-mono-code font-semibold text-amber-900 dark:text-amber-200">{s.cidr}</span>
                    <span className="ml-2 text-amber-800 dark:text-amber-300">{s.name}</span>
                  </div>
                  <Badge tone="amber">{s.pct}% terpakai</Badge>
                </div>
              ))}
              {alerts.expiringAssets.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-xs dark:border-red-800/60 dark:bg-red-950/30"
                >
                  <div>
                    <span className="font-semibold text-red-900 dark:text-red-200">{a.name}</span>
                    <span className="ml-2 font-mono-code text-red-700 dark:text-red-300">{a.assetTag}</span>
                  </div>
                  <span className="text-red-800 dark:text-red-300">
                    Garansi/EOL: {formatDateId(a.warrantyExpiry || a.eolDate)}
                  </span>
                </div>
              ))}
              {alerts.expiringLicenses.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/30"
                >
                  <div>
                    <span className="font-semibold text-amber-900 dark:text-amber-200">{l.name}</span>
                    <span className="ml-2 text-amber-700 dark:text-amber-300">({l.vendor})</span>
                  </div>
                  <span className="text-amber-900 dark:text-amber-200">Exp: {formatDateId(l.expiryDate)}</span>
                </div>
              ))}
              {alerts.credentialsDueRotation.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-md border border-purple-200 bg-purple-50/60 px-3 py-2 text-xs dark:border-purple-800/60 dark:bg-purple-950/30"
                >
                  <div>
                    <span className="font-semibold text-purple-900 dark:text-purple-200">{c.title}</span>
                    <span className="ml-2 font-mono-code text-purple-700 dark:text-purple-300">{c.type}</span>
                  </div>
                  <span className="text-purple-900 dark:text-purple-200">
                    Rotasi: {formatDateId(c.nextRotationAt || c.expiresAt)}
                  </span>
                </div>
              ))}
              {alerts.runbooksDueReview.map((rb) => (
                <div
                  key={rb.id}
                  className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs dark:border-blue-800/60 dark:bg-blue-950/30"
                >
                  <div>
                    <span className="font-semibold text-blue-900 dark:text-blue-200">{rb.title}</span>
                    <span className="ml-2 text-blue-700 dark:text-blue-300">({rb.status})</span>
                  </div>
                  <span className="text-blue-900 dark:text-blue-200">
                    Review: {formatDateId(rb.nextReviewAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Aktivitas Terbaru (hanya untuk role dengan izin audit) */}
      {canViewAuditLogs && (
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Aktivitas Audit Terbaru
            </h2>
            <Link
              href="/audit-logs"
              className="text-xs font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              Lihat Semua →
            </Link>
          </div>
          {recentLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada aktivitas tercatat.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Waktu</th>
                    <th className="py-2 pr-3 font-medium">Pengguna</th>
                    <th className="py-2 pr-3 font-medium">Modul</th>
                    <th className="py-2 pr-3 font-medium">Aksi</th>
                    <th className="py-2 font-medium">Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 font-mono-code text-slate-500 dark:text-slate-400">
                        {formatDateTimeId(log.createdAt)}
                      </td>
                      <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">{log.actorEmail}</td>
                      <td className="py-2 pr-3">
                        <Badge tone="neutral">{log.module}</Badge>
                      </td>
                      <td className="py-2 pr-3 font-mono-code text-slate-800 dark:text-slate-200">
                        {log.action}
                      </td>
                      <td className="py-2 text-slate-600 dark:text-slate-400">
                        {log.entityLabel || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
