"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Network, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  FOCUS_RING_CLASS,
  Input,
  Modal,
  Select,
  StatusBadge,
  Tabs,
  useToast,
} from "@/components/ui/primitives";

export interface VlanRow {
  id: string;
  vlanNumber: number;
  name: string;
  description: string | null;
  site: { id: string; code: string; name: string } | null;
  _count: { subnets: number };
}

export interface SubnetRow {
  id: string;
  cidr: string;
  ipVersion: number;
  name: string;
  gateway: string | null;
  dnsServers: string | null;
  dhcpRange: string | null;
  environment: string;
  usableHosts: number;
  allocatedCount: number;
  availableCount: number;
  utilizationPct: number;
  site: { id: string; code: string; name: string } | null;
  vlan: { id: string; vlanNumber: number; name: string } | null;
}

interface AllocationDetail {
  id: string;
  ipAddress: string;
  status: string;
  role: string;
  interfaceName: string | null;
  dnsName: string | null;
  description: string | null;
  asset: { id: string; assetTag: string; name: string } | null;
  vm: { id: string; name: string } | null;
}

interface SubnetDetailResponse extends SubnetRow {
  cidrInfo: {
    networkAddress: string;
    broadcastAddress: string;
    firstUsable: string;
    lastUsable: string;
    prefixLength: number;
  };
  allocations: AllocationDetail[];
}

function generateIpv4Grid(firstUsable: string, usableHosts: number): string[] {
  if (usableHosts > 256) return [];
  const parts = firstUsable.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some(Number.isNaN)) return [];
  const start =
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    parts[3];
  const ips: string[] = [];
  for (let i = 0; i < usableHosts; i++) {
    const v = (start + i) >>> 0;
    ips.push(`${(v >>> 24) & 255}.${(v >>> 16) & 255}.${(v >>> 8) & 255}.${v & 255}`);
  }
  return ips;
}

export function IpamClient({
  vlans,
  subnets,
  sites,
  assets,
  vms,
  canWrite,
  initialSubnetId,
}: {
  vlans: VlanRow[];
  subnets: SubnetRow[];
  sites: Array<{ id: string; code: string; name: string }>;
  assets: Array<{ id: string; assetTag: string; name: string }>;
  vms: Array<{ id: string; name: string }>;
  canWrite: boolean;
  initialSubnetId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"subnets" | "vlans">("subnets");
  const [selectedSubnetId, setSelectedSubnetId] = useState<string>(
    initialSubnetId && subnets.some((s) => s.id === initialSubnetId)
      ? initialSubnetId
      : (subnets[0]?.id ?? "")
  );
  const [subnetDetail, setSubnetDetail] = useState<SubnetDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "allocation" | "vlan" | "subnet";
    id: string;
    label: string;
  } | null>(null);
  const [releasing, setReleasing] = useState(false);

  const [vlanModalOpen, setVlanModalOpen] = useState(false);
  const [subnetModalOpen, setSubnetModalOpen] = useState(false);
  const [ipModalOpen, setIpModalOpen] = useState(false);
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [vlanForm, setVlanForm] = useState({ siteId: "", vlanNumber: "10", name: "", description: "" });
  const [subnetForm, setSubnetForm] = useState({
    siteId: "",
    vlanId: "",
    cidr: "",
    name: "",
    gateway: "",
    dnsServers: "",
    dhcpRange: "",
    environment: "PRODUCTION",
  });
  const [ipForm, setIpForm] = useState({
    subnetId: "",
    ipAddress: "",
    status: "USED",
    role: "PRODUCTION",
    interfaceName: "",
    dnsName: "",
    description: "",
    ownerType: "none" as "none" | "asset" | "vm",
    assetId: "",
    vmId: "",
  });

  async function fetchSubnetDetail(id: string, signal?: AbortSignal) {
    if (!id) {
      setSubnetDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/v1/ipam/subnets/${id}`, { signal });
      if (res.ok) {
        const json = await res.json();
        setSubnetDetail(json.data);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        toast.error("Gagal memuat detail subnet.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoadingDetail(false);
      }
    }
  }

  useEffect(() => {
    if (!selectedSubnetId) return;
    const controller = new AbortController();
    fetchSubnetDetail(selectedSubnetId, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubnetId]);

  async function submitVlan(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/ipam/vlans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...vlanForm,
          siteId: vlanForm.siteId || null,
          vlanNumber: Number(vlanForm.vlanNumber),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah VLAN.");
        return;
      }
      setVlanModalOpen(false);
      setVlanForm({ siteId: "", vlanNumber: "10", name: "", description: "" });
      toast.success(`VLAN ${vlanForm.vlanNumber} berhasil ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitSubnet(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/ipam/subnets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...subnetForm,
          siteId: subnetForm.siteId || null,
          vlanId: subnetForm.vlanId || null,
          gateway: subnetForm.gateway || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah Subnet.");
        return;
      }
      setSubnetModalOpen(false);
      setSubnetForm({
        siteId: "",
        vlanId: "",
        cidr: "",
        name: "",
        gateway: "",
        dnsServers: "",
        dhcpRange: "",
        environment: "PRODUCTION",
      });
      setSelectedSubnetId(json.data.id);
      toast.success(`Subnet ${subnetForm.cidr} berhasil ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitIp(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingAllocId);
      const res = await fetch(
        isEdit ? `/api/v1/ipam/allocations/${editingAllocId}` : "/api/v1/ipam/allocations",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(isEdit ? {} : { subnetId: ipForm.subnetId || selectedSubnetId, ipAddress: ipForm.ipAddress }),
            status: ipForm.status,
            role: ipForm.role,
            interfaceName: ipForm.interfaceName || null,
            dnsName: ipForm.dnsName || null,
            description: ipForm.description || null,
            assetId: ipForm.ownerType === "asset" ? ipForm.assetId || null : null,
            vmId: ipForm.ownerType === "vm" ? ipForm.vmId || null : null,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui alokasi IP." : "Gagal mengalokasikan IP."));
        return;
      }
      setIpModalOpen(false);
      setEditingAllocId(null);
      toast.success(isEdit ? `Alokasi IP ${ipForm.ipAddress} diperbarui.` : `IP ${ipForm.ipAddress} berhasil dialokasikan.`);
      await fetchSubnetDetail(selectedSubnetId);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setReleasing(true);
    try {
      const url =
        confirmDelete.type === "allocation"
          ? `/api/v1/ipam/allocations/${confirmDelete.id}`
          : confirmDelete.type === "vlan"
            ? `/api/v1/ipam/vlans/${confirmDelete.id}`
            : `/api/v1/ipam/subnets/${confirmDelete.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error?.message || `Gagal menghapus ${confirmDelete.type}.`);
        return;
      }
      toast.success(
        confirmDelete.type === "allocation"
          ? `Alokasi IP ${confirmDelete.label} berhasil dilepaskan.`
          : `${confirmDelete.type === "vlan" ? "VLAN" : "Subnet"} ${confirmDelete.label} dihapus.`
      );
      if (confirmDelete.type === "subnet" && selectedSubnetId === confirmDelete.id) {
        setSelectedSubnetId("");
        setSubnetDetail(null);
      } else if (confirmDelete.type === "allocation") {
        await fetchSubnetDetail(selectedSubnetId);
      }
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setReleasing(false);
    }
  }

  function openAllocateModal(prefillIp = "") {
    setError(null);
    setEditingAllocId(null);
    setIpForm({
      subnetId: selectedSubnetId,
      ipAddress: prefillIp,
      status: "USED",
      role: "PRODUCTION",
      interfaceName: "",
      dnsName: "",
      description: "",
      ownerType: "none",
      assetId: "",
      vmId: "",
    });
    setIpModalOpen(true);
  }

  function openEditAllocationModal(a: AllocationDetail) {
    setError(null);
    setEditingAllocId(a.id);
    setIpForm({
      subnetId: selectedSubnetId,
      ipAddress: a.ipAddress,
      status: a.status,
      role: a.role,
      interfaceName: a.interfaceName || "",
      dnsName: a.dnsName || "",
      description: a.description || "",
      ownerType: a.asset ? "asset" : a.vm ? "vm" : "none",
      assetId: a.asset?.id || "",
      vmId: a.vm?.id || "",
    });
    setIpModalOpen(true);
  }

  const allocByIp = new Map<string, AllocationDetail>();
  if (subnetDetail) {
    for (const a of subnetDetail.allocations) {
      allocByIp.set(a.ipAddress, a);
    }
  }
  const gridIps =
    subnetDetail && subnetDetail.ipVersion === 4 && subnetDetail.usableHosts <= 254
      ? generateIpv4Grid(subnetDetail.cidrInfo.firstUsable, subnetDetail.usableHosts)
      : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            IPAM — VLAN, Subnet &amp; Alokasi IP
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kalkulasi CIDR otomatis, anti-overlap subnet, deteksi konflik duplikat, dan multi-IP per aset/VM.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => { setError(null); setVlanModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Tambah VLAN
            </Button>
            <Button onClick={() => { setError(null); setSubnetModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Tambah Subnet
            </Button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <Tabs
        ariaLabel="Tab modul IPAM"
        value={tab}
        onChange={setTab}
        items={[
          { value: "subnets", label: "Subnets & IP Grid", count: subnets.length },
          { value: "vlans", label: "VLANs", count: vlans.length },
        ]}
      />

      {tab === "vlans" ? (
        vlans.length === 0 ? (
          <EmptyState
            title="Belum ada VLAN"
            description="Tambahkan VLAN untuk mengelompokkan subnet berdasarkan segmentasi jaringan."
          />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">VLAN ID</th>
                  <th className="px-4 py-3 font-semibold">Nama</th>
                  <th className="px-4 py-3 font-semibold">Site</th>
                  <th className="px-4 py-3 font-semibold">Subnet Terkait</th>
                  <th className="px-4 py-3 font-semibold">Deskripsi</th>
                  {canWrite && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {vlans.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono-code font-bold text-slate-900 dark:text-slate-100">VLAN {v.vlanNumber}</td>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{v.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{v.site ? v.site.code : "Global"}</td>
                    <td className="px-4 py-3 font-mono-code">{v._count.subnets}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{v.description || "—"}</td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              type: "vlan",
                              id: v.id,
                              label: `VLAN ${v.vlanNumber} (${v.name})`,
                            })
                          }
                          className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                          title="Hapus VLAN"
                          aria-label={`Hapus VLAN ${v.vlanNumber}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Subnet List */}
          <div className="lg:col-span-4 space-y-2.5">
            {subnets.length === 0 ? (
              <EmptyState
                title="Belum ada Subnet"
                description="Buat Subnet CIDR pertama (mis. 10.10.20.0/24) untuk mulai mengalokasikan IP."
              />
            ) : (
              subnets.map((s) => {
                const active = s.id === selectedSubnetId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSubnetId(s.id)}
                    className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                        : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-code text-sm font-bold">{s.cidr}</span>
                      <span className={`font-mono-code text-xs ${active ? "text-slate-300" : "text-slate-600 dark:text-slate-400"}`}>
                        {s.utilizationPct}%
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium">{s.name}</div>
                    <div className={`mt-1 text-[11px] ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                      {s.vlan ? `VLAN ${s.vlan.vlanNumber}` : "Tanpa VLAN"} • {s.allocatedCount}/{s.usableHosts} IP
                    </div>
                    <div className={`mt-2 h-1.5 w-full rounded-full ${active ? "bg-slate-700" : "bg-slate-100"}`}>
                      <div
                        className={`h-full rounded-full ${
                          s.utilizationPct >= 80
                            ? "bg-red-500"
                            : active
                              ? "bg-emerald-400"
                              : "bg-slate-900"
                        }`}
                        style={{ width: `${s.utilizationPct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Subnet Detail + IP Utilization Grid */}
          <div className="lg:col-span-8 space-y-4">
            {loadingDetail ? (
              <Card className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Memuat detail subnet...</Card>
            ) : !subnetDetail ? (
              <EmptyState
                title="Pilih Subnet"
                description="Pilih salah satu subnet di panel kiri untuk melihat IP Utilization Grid dan daftar alokasi."
              />
            ) : (
              <>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Network className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                        <h2 className="font-mono-code text-base font-bold text-slate-900 dark:text-slate-100">
                          {subnetDetail.cidr}
                        </h2>
                        <StatusBadge status={subnetDetail.environment} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {subnetDetail.name} • Range Usable:{" "}
                        <span className="font-mono-code">
                          {subnetDetail.cidrInfo.firstUsable} – {subnetDetail.cidrInfo.lastUsable}
                        </span>
                        {subnetDetail.gateway ? ` • GW: ${subnetDetail.gateway}` : ""}
                      </p>
                    </div>
                    {canWrite && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmDelete({
                              type: "subnet",
                              id: subnetDetail.id,
                              label: `${subnetDetail.cidr} (${subnetDetail.name})`,
                            })
                          }
                          title="Hapus Subnet"
                          aria-label={`Hapus subnet ${subnetDetail.cidr}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                        </Button>
                        <Button size="sm" onClick={() => openAllocateModal("")}>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Alokasikan IP
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Visual IP Grid (untuk /24 atau lebih kecil) */}
                  {gridIps.length > 0 && (
                    <div className="mt-4">
                      <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          IP Utilization Grid (Klik slot kosong untuk alokasi cepat)
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-xs bg-sky-600" /> Used</span>
                          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-400" /> Reserved</span>
                          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-xs bg-violet-500" /> DHCP</span>
                          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-300 bg-white" /> Available</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-8 md:grid-cols-12 xl:grid-cols-16 gap-1">
                        {gridIps.map((ip) => {
                          const alloc = allocByIp.get(ip);
                          const lastOctet = ip.split(".")[3];
                          const cls = !alloc
                            ? "border-slate-200 bg-white text-slate-600 hover:border-slate-900 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-200"
                            : alloc.status === "RESERVED"
                              ? "border-amber-500 bg-amber-400 text-slate-950 font-semibold"
                              : alloc.status === "DHCP"
                                ? "border-violet-600 bg-violet-500 text-white font-semibold"
                                : "border-sky-700 bg-sky-600 text-white font-semibold";
                          const tooltip = alloc
                            ? `${ip} — ${alloc.status} (${alloc.asset?.name || alloc.vm?.name || alloc.dnsName || alloc.role})`
                            : `${ip} — Tersedia (klik untuk alokasi)`;
                          return (
                            <button
                              key={ip}
                              type="button"
                              disabled={!canWrite && !alloc}
                              onClick={() => {
                                if (!alloc && canWrite) openAllocateModal(ip);
                              }}
                              title={tooltip}
                              aria-label={tooltip}
                              className={`min-h-7 rounded-xs border font-mono-code text-[10px] transition-colors cursor-pointer ${FOCUS_RING_CLASS} ${cls}`}
                            >
                              .{lastOctet}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </Card>

                {/* Allocations Table */}
                <Card className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">IP Address</th>
                        <th className="px-4 py-2.5 font-semibold">Status &amp; Role</th>
                        <th className="px-4 py-2.5 font-semibold">Pemilik (Aset / VM)</th>
                        <th className="px-4 py-2.5 font-semibold">DNS / Interface</th>
                        {canWrite && <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {subnetDetail.allocations.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            Belum ada IP dialokasikan pada subnet ini.
                          </td>
                        </tr>
                      ) : (
                        subnetDetail.allocations.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-2.5 font-mono-code font-semibold text-slate-900 dark:text-slate-100">
                              {a.ipAddress}
                            </td>
                            <td className="px-4 py-2.5 space-x-1">
                              <StatusBadge status={a.status} />
                              <Badge tone="neutral">{a.role}</Badge>
                            </td>
                            <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                              {a.asset
                                ? `${a.asset.assetTag} — ${a.asset.name}`
                                : a.vm
                                  ? `VM: ${a.vm.name}`
                                  : "—"}
                            </td>
                            <td className="px-4 py-2.5 font-mono-code text-slate-600 dark:text-slate-400">
                              {[a.dnsName, a.interfaceName].filter(Boolean).join(" • ") || "—"}
                            </td>
                            {canWrite && (
                              <td className="px-4 py-2.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditAllocationModal(a)}
                                    className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                                    title="Edit Alokasi IP"
                                    aria-label={`Edit alokasi IP ${a.ipAddress}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDelete({ type: "allocation", id: a.id, label: a.ipAddress })
                                    }
                                    className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                                    title="Lepaskan IP"
                                    aria-label={`Lepaskan alokasi IP ${a.ipAddress}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal VLAN */}
      <Modal open={vlanModalOpen} onClose={() => setVlanModalOpen(false)} title="Tambah VLAN">
        <form onSubmit={submitVlan} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="VLAN ID (1–4094)" required>
              <Input type="number" min={1} max={4094} required value={vlanForm.vlanNumber} onChange={(e) => setVlanForm({ ...vlanForm, vlanNumber: e.target.value })} />
            </Field>
            <Field label="Site">
              <Select value={vlanForm.siteId} onChange={(e) => setVlanForm({ ...vlanForm, siteId: e.target.value })}>
                <option value="">Global / Semua Site</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Nama VLAN" required>
            <Input required value={vlanForm.name} onChange={(e) => setVlanForm({ ...vlanForm, name: e.target.value })} placeholder="VLAN_PROD_SERVERS" />
          </Field>
          <Field label="Deskripsi">
            <Input value={vlanForm.description} onChange={(e) => setVlanForm({ ...vlanForm, description: e.target.value })} />
          </Field>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVlanModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan VLAN"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Subnet */}
      <Modal open={subnetModalOpen} onClose={() => setSubnetModalOpen(false)} title="Tambah Subnet (CIDR)">
        <form onSubmit={submitSubnet} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prefix CIDR" required>
              <Input required value={subnetForm.cidr} onChange={(e) => setSubnetForm({ ...subnetForm, cidr: e.target.value })} placeholder="10.10.20.0/24" className="font-mono-code" />
            </Field>
            <Field label="Environment">
              <Select value={subnetForm.environment} onChange={(e) => setSubnetForm({ ...subnetForm, environment: e.target.value })}>
                <option value="PRODUCTION">Production</option>
                <option value="MANAGEMENT">Management</option>
                <option value="STAGING">Staging</option>
                <option value="DEVELOPMENT">Development</option>
                <option value="DR">DR</option>
              </Select>
            </Field>
          </div>
          <Field label="Nama Subnet" required>
            <Input required value={subnetForm.name} onChange={(e) => setSubnetForm({ ...subnetForm, name: e.target.value })} placeholder="Server Production App Tier" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Site">
              <Select value={subnetForm.siteId} onChange={(e) => setSubnetForm({ ...subnetForm, siteId: e.target.value })}>
                <option value="">— Opsional —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </Select>
            </Field>
            <Field label="VLAN">
              <Select value={subnetForm.vlanId} onChange={(e) => setSubnetForm({ ...subnetForm, vlanId: e.target.value })}>
                <option value="">— Opsional —</option>
                {vlans.map((v) => <option key={v.id} value={v.id}>VLAN {v.vlanNumber} — {v.name}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Gateway IP">
              <Input value={subnetForm.gateway} onChange={(e) => setSubnetForm({ ...subnetForm, gateway: e.target.value })} placeholder="10.10.20.1" className="font-mono-code" />
            </Field>
            <Field label="DNS Servers">
              <Input value={subnetForm.dnsServers} onChange={(e) => setSubnetForm({ ...subnetForm, dnsServers: e.target.value })} placeholder="10.10.1.53, 10.10.1.54" />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSubnetModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Subnet"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Alokasi / Edit IP */}
      <Modal
        open={ipModalOpen}
        onClose={() => {
          setIpModalOpen(false);
          setEditingAllocId(null);
        }}
        title={editingAllocId ? `Edit Alokasi IP — ${ipForm.ipAddress}` : "Alokasikan IP Address"}
      >
        <form onSubmit={submitIp} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="IP Address" required>
              <Input required disabled={Boolean(editingAllocId)} value={ipForm.ipAddress} onChange={(e) => setIpForm({ ...ipForm, ipAddress: e.target.value })} placeholder="10.10.20.15" className="font-mono-code" />
            </Field>
            <Field label="Status">
              <Select value={ipForm.status} onChange={(e) => setIpForm({ ...ipForm, status: e.target.value })}>
                <option value="USED">Used</option>
                <option value="RESERVED">Reserved</option>
                <option value="DHCP">DHCP</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role IP">
              <Select value={ipForm.role} onChange={(e) => setIpForm({ ...ipForm, role: e.target.value })}>
                <option value="PRODUCTION">Production</option>
                <option value="MANAGEMENT_ILO">Management / iLO / iDRAC</option>
                <option value="CLUSTER">Cluster / Heartbeat</option>
                <option value="VIP_FLOATING">VIP / Floating IP</option>
                <option value="WAN">WAN</option>
                <option value="DMZ">DMZ</option>
                <option value="OTHER">Lainnya</option>
              </Select>
            </Field>
            <Field label="Interface">
              <Input value={ipForm.interfaceName} onChange={(e) => setIpForm({ ...ipForm, interfaceName: e.target.value })} placeholder="ens192 / iDRAC / wan1" />
            </Field>
          </div>
          <Field label="Tautkan Pemilik">
            <Select value={ipForm.ownerType} onChange={(e) => setIpForm({ ...ipForm, ownerType: e.target.value as "none" | "asset" | "vm", assetId: "", vmId: "" })}>
              <option value="none">Tidak ditautkan (Standalone / Reserved)</option>
              <option value="vm">VM Server</option>
              <option value="asset">Aset Fisik (Server / Firewall / Switch)</option>
            </Select>
          </Field>
          {ipForm.ownerType === "vm" && (
            <Field label="Pilih VM">
              <Select value={ipForm.vmId} onChange={(e) => setIpForm({ ...ipForm, vmId: e.target.value })}>
                <option value="">— Pilih VM —</option>
                {vms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            </Field>
          )}
          {ipForm.ownerType === "asset" && (
            <Field label="Pilih Aset Fisik">
              <Select value={ipForm.assetId} onChange={(e) => setIpForm({ ...ipForm, assetId: e.target.value })}>
                <option value="">— Pilih Aset —</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label="DNS / Hostname">
            <Input value={ipForm.dnsName} onChange={(e) => setIpForm({ ...ipForm, dnsName: e.target.value })} placeholder="erp-db-01.corp.local" />
          </Field>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setIpModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Alokasikan IP"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title={
          confirmDelete?.type === "allocation"
            ? "Lepaskan Alokasi IP"
            : confirmDelete?.type === "vlan"
              ? "Hapus VLAN"
              : "Hapus Subnet"
        }
        message={
          confirmDelete?.type === "allocation"
            ? `Yakin ingin melepaskan alokasi IP ${confirmDelete.label}?`
            : confirmDelete?.type === "vlan"
              ? `Hapus ${confirmDelete.label}? Pastikan tidak ada subnet terkait.`
              : `Hapus subnet ${confirmDelete?.label ?? ""}? Pastikan tidak ada alokasi IP aktif di dalamnya.`
        }
        confirmLabel={confirmDelete?.type === "allocation" ? "Lepaskan IP" : "Hapus"}
        loading={releasing}
      />
    </div>
  );
}
