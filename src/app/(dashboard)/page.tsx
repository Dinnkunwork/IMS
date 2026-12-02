import Link from "next/link";
import {
  AlertTriangle,
  AppWindow,
  Building2,
  Cpu,
  HardDrive,
  Network,
  Server,
  Shield,
} from "lucide-react";
import { getDashboardSummary } from "@/services/cmdb.service";
import { formatDateId, formatDateTimeId } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

function CapacityBar({
  label,
  used,
  total,
  unit,
}: {
  label: string;
  used: number;
  total: number;
  unit: string;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const barColor =
    pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-slate-900";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono-code text-slate-600">
          {used.toLocaleString("id-ID")} / {total.toLocaleString("id-ID")} {unit} ({pct}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default async function DashboardPage() {
  const summary = await getDashboardSummary();
  const { kpi, capacity, alerts, recentLogs } = summary;
  const ipUtilPct =
    kpi.totalUsableIps > 0
      ? Math.round((kpi.totalAllocatedIps / kpi.totalUsableIps) * 100)
      : 0;

  const kpiCards = [
    { label: "Physical Server", value: kpi.physicalServers, icon: Server, href: "/assets" },
    { label: "VM Server", value: kpi.totalVms, icon: Cpu, href: "/vms" },
    { label: "Firewall & Network", value: kpi.firewalls + kpi.networkDevices, icon: Shield, href: "/assets" },
    { label: "Total Aset Infra", value: kpi.totalAssets, icon: HardDrive, href: "/assets" },
    { label: "Aplikasi / Service", value: kpi.totalApplications, icon: AppWindow, href: "/applications" },
    { label: "Site / Rack", value: `${kpi.totalSites} / ${kpi.totalRacks}`, icon: Building2, href: "/sites" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Dashboard Infrastruktur
        </h1>
        <p className="text-xs text-slate-500">
          Ringkasan inventaris CMDB, alokasi kapasitas host vs VM, utilisasi IPAM, dan pengingat expiry.
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} href={card.href}>
              <Card className="p-4 transition-colors hover:border-slate-300">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-medium">{card.label}</span>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  {card.value}
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Kapasitas Host vs VM + IPAM */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Alokasi Kapasitas &amp; IPAM
            </h2>
            <Badge tone="neutral">{kpi.totalSubnets} Subnet</Badge>
          </div>
          <CapacityBar label="vCPU VM vs Physical Cores" used={capacity.vmVcpu} total={capacity.hostCores} unit="Core" />
          <CapacityBar label="RAM VM vs Physical RAM" used={capacity.vmRamGb} total={capacity.hostRamGb} unit="GB" />
          <CapacityBar label="Disk VM vs Physical Storage" used={capacity.vmDiskGb} total={capacity.hostStorageGb} unit="GB" />
          <CapacityBar label="Alokasi IP vs Total Usable IP" used={kpi.totalAllocatedIps} total={kpi.totalUsableIps} unit="IP" />
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <Network className="h-3.5 w-3.5" /> Utilisasi IPAM Global: {ipUtilPct}%
            </span>
            <Link href="/ipam" className="font-medium text-slate-900 hover:underline">
              Buka IPAM →
            </Link>
          </div>
        </Card>

        {/* Panel Alerts */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Pengingat &amp; Peringatan (≤ 60 Hari)
            </h2>
          </div>

          {alerts.expiringAssets.length === 0 &&
          alerts.expiringLicenses.length === 0 &&
          alerts.highUtilSubnets.length === 0 ? (
            <p className="rounded-md bg-emerald-50 p-4 text-xs text-emerald-700">
              Tidak ada aset/lisensi mendekati expiry atau subnet dengan utilisasi ≥ 80%.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {alerts.highUtilSubnets.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono-code font-semibold text-amber-900">{s.cidr}</span>
                    <span className="ml-2 text-amber-800">{s.name}</span>
                  </div>
                  <Badge tone="amber">{s.pct}% terpakai</Badge>
                </div>
              ))}
              {alerts.expiringAssets.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-red-900">{a.name}</span>
                    <span className="ml-2 font-mono-code text-red-700">{a.assetTag}</span>
                  </div>
                  <span className="text-red-800">
                    Garansi/EOL: {formatDateId(a.warrantyExpiry || a.eolDate)}
                  </span>
                </div>
              ))}
              {alerts.expiringLicenses.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-amber-900">{l.name}</span>
                    <span className="ml-2 text-amber-700">({l.vendor})</span>
                  </div>
                  <span className="text-amber-900">Exp: {formatDateId(l.expiryDate)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Aktivitas Terbaru */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Aktivitas Audit Terbaru</h2>
          <Link href="/audit-logs" className="text-xs font-medium text-slate-700 hover:underline">
            Lihat Semua →
          </Link>
        </div>
        {recentLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Belum ada aktivitas tercatat.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Waktu</th>
                  <th className="py-2 pr-3 font-medium">Pengguna</th>
                  <th className="py-2 pr-3 font-medium">Modul</th>
                  <th className="py-2 pr-3 font-medium">Aksi</th>
                  <th className="py-2 font-medium">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono-code text-slate-500">
                      {formatDateTimeId(log.createdAt)}
                    </td>
                    <td className="py-2 pr-3 text-slate-700">{log.actorEmail}</td>
                    <td className="py-2 pr-3">
                      <Badge tone="neutral">{log.module}</Badge>
                    </td>
                    <td className="py-2 pr-3 font-mono-code text-slate-800">{log.action}</td>
                    <td className="py-2 text-slate-600">{log.entityLabel || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
