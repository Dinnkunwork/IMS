"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDateId } from "@/lib/utils";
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

export interface AssetRow {
  id: string;
  assetTag: string;
  name: string;
  hostname: string | null;
  category: string;
  status: string;
  environment: string;
  vendor: string | null;
  model: string | null;
  serialNumber: string | null;
  uStart: number | null;
  uHeight: number | null;
  warrantyExpiry: string | null;
  eolDate: string | null;
  picName: string | null;
  site: { id: string; code: string; name: string } | null;
  rack: { id: string; code: string; name: string } | null;
  physicalServer: {
    cpuCoresTotal: number | null;
    ramTotalGb: number | null;
    storageTotalGb: number | null;
    hypervisorType: string | null;
  } | null;
  ipAllocations: Array<{ id: string; ipAddress: string; role: string }>;
  _count: { hostedVms: number; licenses: number };
}

export interface LicenseRow {
  id: string;
  name: string;
  vendor: string;
  licenseType: string | null;
  quantity: number;
  expiryDate: string | null;
  poNumber: string | null;
  asset: { id: string; assetTag: string; name: string } | null;
}

interface AssetDetail360 {
  id: string;
  assetTag: string;
  name: string;
  hostname: string | null;
  category: string;
  status: string;
  environment: string;
  vendor: string | null;
  model: string | null;
  serialNumber: string | null;
  uStart: number | null;
  uHeight: number | null;
  warrantyExpiry: string | null;
  eolDate: string | null;
  picName: string | null;
  site: { code: string; name: string } | null;
  rack: { code: string; name: string } | null;
  physicalServer: {
    cpuCoresTotal: number | null;
    ramTotalGb: number | null;
    storageTotalGb: number | null;
    hypervisorType: string | null;
    mgmtInterface: string | null;
  } | null;
  hostedVms: Array<{
    id: string;
    name: string;
    status: string;
    vcpu: number;
    ramGb: number;
    ipAllocations: Array<{ id: string; ipAddress: string }>;
  }>;
  ipAllocations: Array<{
    id: string;
    ipAddress: string;
    role: string;
    interfaceName: string | null;
    subnet: { id: string; cidr: string; name: string };
  }>;
  licenses: Array<{ id: string; name: string; vendor: string; expiryDate: string | null }>;
  applicationHosts: Array<{
    application: { id: string; code: string; name: string; criticality: string };
  }>;
}

const INITIAL_ASSET_FORM = {
  assetTag: "",
  name: "",
  hostname: "",
  category: "PHYSICAL_SERVER",
  status: "ACTIVE",
  environment: "PRODUCTION",
  vendor: "",
  model: "",
  serialNumber: "",
  siteId: "",
  rackId: "",
  uStart: "",
  uHeight: "2",
  warrantyExpiry: "",
  eolDate: "",
  picName: "",
  department: "",
  cpuModel: "",
  cpuCoresTotal: "",
  ramTotalGb: "",
  storageTotalGb: "",
  hypervisorType: "Proxmox VE",
  mgmtInterface: "iDRAC",
};

const INITIAL_LICENSE_FORM = {
  name: "",
  vendor: "",
  licenseType: "Subscription",
  quantity: "1",
  assetId: "",
  expiryDate: "",
  poNumber: "",
};

export function AssetsClient({
  assets,
  licenses,
  sites,
  racks,
  canWrite,
  initialSearch = "",
}: {
  assets: AssetRow[];
  licenses: LicenseRow[];
  sites: Array<{ id: string; code: string; name: string }>;
  racks: Array<{ id: string; siteId: string; code: string; name: string; totalUnits: number }>;
  canWrite: boolean;
  initialSearch?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"assets" | "licenses">("assets");
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [editingLicenseId, setEditingLicenseId] = useState<string | null>(null);
  const [detailAsset, setDetailAsset] = useState<AssetDetail360 | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "asset" | "license";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState(INITIAL_ASSET_FORM);
  const [licForm, setLicForm] = useState(INITIAL_LICENSE_FORM);

  function openCreateAsset() {
    setError(null);
    setEditingAssetId(null);
    setForm(INITIAL_ASSET_FORM);
    setAssetModalOpen(true);
  }

  function openEditAsset(a: AssetRow) {
    setError(null);
    setEditingAssetId(a.id);
    setForm({
      assetTag: a.assetTag,
      name: a.name,
      hostname: a.hostname || "",
      category: a.category,
      status: a.status,
      environment: a.environment,
      vendor: a.vendor || "",
      model: a.model || "",
      serialNumber: a.serialNumber || "",
      siteId: a.site?.id || "",
      rackId: a.rack?.id || "",
      uStart: a.uStart != null ? String(a.uStart) : "",
      uHeight: a.uHeight != null ? String(a.uHeight) : "2",
      warrantyExpiry: a.warrantyExpiry ? a.warrantyExpiry.slice(0, 10) : "",
      eolDate: a.eolDate ? a.eolDate.slice(0, 10) : "",
      picName: a.picName || "",
      department: "",
      cpuModel: "",
      cpuCoresTotal: a.physicalServer?.cpuCoresTotal != null ? String(a.physicalServer.cpuCoresTotal) : "",
      ramTotalGb: a.physicalServer?.ramTotalGb != null ? String(a.physicalServer.ramTotalGb) : "",
      storageTotalGb: a.physicalServer?.storageTotalGb != null ? String(a.physicalServer.storageTotalGb) : "",
      hypervisorType: a.physicalServer?.hypervisorType || "Proxmox VE",
      mgmtInterface: "iDRAC",
    });
    setAssetModalOpen(true);
  }

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (categoryFilter && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q) ||
        (a.hostname?.toLowerCase().includes(q) ?? false) ||
        (a.serialNumber?.toLowerCase().includes(q) ?? false) ||
        (a.vendor?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [assets, search, categoryFilter]);

  const racksForSite = useMemo(
    () => (form.siteId ? racks.filter((r) => r.siteId === form.siteId) : racks),
    [racks, form.siteId]
  );

  async function submitAsset(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        assetTag: form.assetTag,
        name: form.name,
        hostname: form.hostname || null,
        category: form.category,
        status: form.status,
        environment: form.environment,
        vendor: form.vendor || null,
        model: form.model || null,
        serialNumber: form.serialNumber || null,
        siteId: form.siteId || null,
        rackId: form.rackId || null,
        uStart: form.uStart ? Number(form.uStart) : null,
        uHeight: form.rackId && form.uStart ? Number(form.uHeight || 1) : null,
        warrantyExpiry: form.warrantyExpiry || null,
        eolDate: form.eolDate || null,
        picName: form.picName || null,
        department: form.department || null,
        ...(form.category === "PHYSICAL_SERVER"
          ? {
              physicalServer: {
                cpuModel: form.cpuModel || null,
                cpuCoresTotal: form.cpuCoresTotal ? Number(form.cpuCoresTotal) : null,
                ramTotalGb: form.ramTotalGb ? Number(form.ramTotalGb) : null,
                storageTotalGb: form.storageTotalGb ? Number(form.storageTotalGb) : null,
                hypervisorType: form.hypervisorType || null,
                mgmtInterface: form.mgmtInterface || null,
              },
            }
          : {}),
      };
      const isEdit = Boolean(editingAssetId);
      const res = await fetch(isEdit ? `/api/v1/assets/${editingAssetId}` : "/api/v1/assets", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui aset." : "Gagal menambah aset."));
        return;
      }
      setAssetModalOpen(false);
      setEditingAssetId(null);
      setForm(INITIAL_ASSET_FORM);
      toast.success(isEdit ? `Aset ${form.assetTag} berhasil diperbarui.` : `Aset ${form.assetTag} berhasil ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function openAssetDetail360(id: string) {
    setDetailOpen(true);
    setDetailAsset(null);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/v1/assets/${id}`);
      if (!res.ok) {
        toast.error("Gagal memuat detail aset.");
        setDetailOpen(false);
        return;
      }
      const json = await res.json();
      setDetailAsset(json.data);
    } finally {
      setLoadingDetail(false);
    }
  }

  function openEditLicense(l: LicenseRow) {
    setError(null);
    setEditingLicenseId(l.id);
    setLicForm({
      name: l.name,
      vendor: l.vendor,
      licenseType: l.licenseType || "Subscription",
      quantity: String(l.quantity),
      assetId: l.asset?.id || "",
      expiryDate: l.expiryDate ? l.expiryDate.slice(0, 10) : "",
      poNumber: l.poNumber || "",
    });
    setLicenseModalOpen(true);
  }

  async function submitLicense(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingLicenseId);
      const res = await fetch(
        isEdit ? `/api/v1/licenses/${editingLicenseId}` : "/api/v1/licenses",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...licForm,
            quantity: Number(licForm.quantity),
            assetId: licForm.assetId || null,
            expiryDate: licForm.expiryDate || null,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui lisensi." : "Gagal menambah lisensi."));
        return;
      }
      setLicenseModalOpen(false);
      setEditingLicenseId(null);
      setLicForm(INITIAL_LICENSE_FORM);
      toast.success(isEdit ? `Lisensi "${licForm.name}" diperbarui.` : `Lisensi "${licForm.name}" berhasil ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const url =
        confirmDelete.type === "asset"
          ? `/api/v1/assets/${confirmDelete.id}`
          : `/api/v1/licenses/${confirmDelete.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        toast.error(`Gagal menghapus ${confirmDelete.type === "asset" ? "aset" : "lisensi"}.`);
        return;
      }
      toast.success(
        confirmDelete.type === "asset"
          ? `Aset ${confirmDelete.label} dinonaktifkan.`
          : `Lisensi ${confirmDelete.label} dihapus.`
      );
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Aset Infrastruktur &amp; Lisensi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventaris Physical Server, Firewall, Switch, Router, Storage, UPS, beserta lifecycle &amp; lisensi.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setError(null);
                setEditingLicenseId(null);
                setLicForm(INITIAL_LICENSE_FORM);
                setLicenseModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Lisensi
            </Button>
            <Button onClick={openCreateAsset}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Aset
            </Button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <Tabs
        ariaLabel="Tab aset dan lisensi"
        value={tab}
        onChange={setTab}
        items={[
          { value: "assets", label: "Aset Perangkat", count: assets.length },
          { value: "licenses", label: "Lisensi Infrastruktur", count: licenses.length },
        ]}
      />

      {tab === "assets" ? (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="w-full sm:w-72">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Cari aset infrastruktur"
                placeholder="Cari Asset Tag, Nama, Hostname, SN..."
              />
            </div>
            <div className="w-full sm:w-52">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori aset"
              >
                <option value="">Semua Kategori</option>
                <option value="PHYSICAL_SERVER">Physical Server</option>
                <option value="FIREWALL">Firewall</option>
                <option value="SWITCH">Switch</option>
                <option value="ROUTER">Router</option>
                <option value="ACCESS_POINT">Access Point</option>
                <option value="STORAGE">Storage (SAN/NAS)</option>
                <option value="UPS">UPS</option>
                <option value="LOAD_BALANCER">Load Balancer</option>
                <option value="OTHER">Lainnya</option>
              </Select>
            </div>
          </div>

          {filteredAssets.length === 0 ? (
            <EmptyState
              title="Belum ada Aset Infrastruktur"
              description="Tambahkan Physical Server, Firewall, Switch, atau device infrastruktur lainnya."
            />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Asset Tag / Nama</th>
                    <th className="px-4 py-3 font-semibold">Kategori</th>
                    <th className="px-4 py-3 font-semibold">Lokasi / Rack</th>
                    <th className="px-4 py-3 font-semibold">IP Terdaftar</th>
                    <th className="px-4 py-3 font-semibold">Spek / VM</th>
                    <th className="px-4 py-3 font-semibold">Garansi / EOL</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    {canWrite && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openAssetDetail360(a.id)}
                          className={`text-left hover:underline cursor-pointer ${FOCUS_RING_CLASS} rounded`}
                        >
                          <div className="font-mono-code font-semibold text-slate-900 dark:text-slate-100">{a.assetTag}</div>
                          <div className="font-medium text-slate-800 dark:text-slate-200">{a.name}</div>
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {[a.vendor, a.model, a.serialNumber ? `SN: ${a.serialNumber}` : null]
                            .filter(Boolean)
                            .join(" • ") || "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="neutral">{a.category.replaceAll("_", " ")}</Badge>
                        <div className="mt-1"><StatusBadge status={a.environment} /></div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {a.site ? `${a.site.code}` : "—"}
                        {a.rack && (
                          <div className="font-mono-code text-[11px] text-slate-500">
                            {a.rack.code} {a.uStart ? `• U${a.uStart} (${a.uHeight || 1}U)` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {a.ipAllocations.length === 0 ? (
                          <span className="text-slate-500 dark:text-slate-400">—</span>
                        ) : (
                          <div className="space-y-0.5">
                            {a.ipAllocations.map((ip) => (
                              <div key={ip.id} className="font-mono-code text-[11px] text-slate-800 dark:text-slate-200">
                                {ip.ipAddress} <span className="text-slate-500 dark:text-slate-400">({ip.role})</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {a.physicalServer ? (
                          <div>
                            <div className="font-mono-code text-[11px]">
                              {a.physicalServer.cpuCoresTotal ?? "—"}C / {a.physicalServer.ramTotalGb ?? "—"}GB / {a.physicalServer.storageTotalGb ?? "—"}GB
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {a.physicalServer.hypervisorType || "Baremetal"} • {a._count.hostedVms} VM
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <div>W: {formatDateId(a.warrantyExpiry)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">EOL: {formatDateId(a.eolDate)}</div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openAssetDetail360(a.id)}
                              className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                              title="Lihat Detail 360°"
                              aria-label={`Lihat detail aset ${a.assetTag}`}
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditAsset(a)}
                              className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                              title="Edit Aset"
                              aria-label={`Edit aset ${a.assetTag} ${a.name}`}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  type: "asset",
                                  id: a.id,
                                  label: `${a.assetTag} (${a.name})`,
                                })
                              }
                              className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                              title="Hapus Aset"
                              aria-label={`Hapus aset ${a.assetTag} ${a.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      ) : (
        <Card className="overflow-x-auto">
          {licenses.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Belum ada Lisensi Infrastruktur"
                description="Catat lisensi VMware, FortiGuard, Windows Server, atau kontrak support hardware."
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nama Lisensi</th>
                  <th className="px-4 py-3 font-semibold">Vendor &amp; Tipe</th>
                  <th className="px-4 py-3 font-semibold">Qty</th>
                  <th className="px-4 py-3 font-semibold">Aset Terkait</th>
                  <th className="px-4 py-3 font-semibold">Kadaluarsa</th>
                  {canWrite && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {licenses.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{l.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{l.vendor} • {l.licenseType || "—"}</td>
                    <td className="px-4 py-3 font-mono-code">{l.quantity}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {l.asset ? `${l.asset.assetTag} — ${l.asset.name}` : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono-code">{formatDateId(l.expiryDate)}</td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditLicense(l)}
                            className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                            title="Edit Lisensi"
                            aria-label={`Edit lisensi ${l.name}`}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ type: "license", id: l.id, label: l.name })
                            }
                            className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                            title="Hapus Lisensi"
                            aria-label={`Hapus lisensi ${l.name}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {/* Modal Tambah / Edit Aset */}
      <Modal
        open={assetModalOpen}
        onClose={() => {
          setAssetModalOpen(false);
          setEditingAssetId(null);
        }}
        title={editingAssetId ? `Edit Aset — ${form.assetTag}` : "Tambah Aset Infrastruktur"}
        description="Catat perangkat fisik, penempatan rack U, dan lifecycle garansi/EOL."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitAsset} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Asset Tag" required>
              <Input required value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} placeholder="AST-SRV-001" />
            </Field>
            <Field label="Kategori" required>
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="PHYSICAL_SERVER">Physical Server</option>
                <option value="FIREWALL">Firewall</option>
                <option value="SWITCH">Switch</option>
                <option value="ROUTER">Router</option>
                <option value="ACCESS_POINT">Access Point</option>
                <option value="STORAGE">Storage (SAN/NAS)</option>
                <option value="UPS">UPS</option>
                <option value="LOAD_BALANCER">Load Balancer</option>
                <option value="OTHER">Lainnya</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nama Perangkat" required>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Proxmox Host 01" />
            </Field>
            <Field label="Hostname">
              <Input value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} placeholder="pve-node-01.corp.local" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Vendor">
              <Input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Dell / HPE / Fortinet" />
            </Field>
            <Field label="Model">
              <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="PowerEdge R750" />
            </Field>
            <Field label="Serial Number">
              <Input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Site">
              <Select value={form.siteId} onChange={(e) => setForm({ ...form, siteId: e.target.value, rackId: "" })}>
                <option value="">— Pilih Site —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </Select>
            </Field>
            <Field label="Rack">
              <Select value={form.rackId} onChange={(e) => setForm({ ...form, rackId: e.target.value })}>
                <option value="">— Pilih Rack —</option>
                {racksForSite.map((r) => <option key={r.id} value={r.id}>{r.code} ({r.totalUnits}U)</option>)}
              </Select>
            </Field>
            <Field label="Posisi U Awal">
              <Input type="number" min={1} max={60} value={form.uStart} onChange={(e) => setForm({ ...form, uStart: e.target.value })} placeholder="10" />
            </Field>
            <Field label="Tinggi (U)">
              <Input type="number" min={1} max={12} value={form.uHeight} onChange={(e) => setForm({ ...form, uHeight: e.target.value })} placeholder="2" />
            </Field>
          </div>

          {form.category === "PHYSICAL_SERVER" && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3 space-y-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Spesifikasi Physical Server</div>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Total CPU Cores">
                  <Input type="number" value={form.cpuCoresTotal} onChange={(e) => setForm({ ...form, cpuCoresTotal: e.target.value })} placeholder="64" />
                </Field>
                <Field label="Total RAM (GB)">
                  <Input type="number" value={form.ramTotalGb} onChange={(e) => setForm({ ...form, ramTotalGb: e.target.value })} placeholder="256" />
                </Field>
                <Field label="Total Storage (GB)">
                  <Input type="number" value={form.storageTotalGb} onChange={(e) => setForm({ ...form, storageTotalGb: e.target.value })} placeholder="8000" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hypervisor / OS">
                  <Input value={form.hypervisorType} onChange={(e) => setForm({ ...form, hypervisorType: e.target.value })} placeholder="Proxmox VE 8.2 / ESXi 8" />
                </Field>
                <Field label="Out-of-Band Mgmt">
                  <Input value={form.mgmtInterface} onChange={(e) => setForm({ ...form, mgmtInterface: e.target.value })} placeholder="iDRAC 9 / iLO 6" />
                </Field>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="STAGING">Staging</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="SPARE">Spare</option>
                <option value="DECOMMISSIONED">Decommissioned</option>
              </Select>
            </Field>
            <Field label="Garansi Berakhir">
              <Input type="date" value={form.warrantyExpiry} onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })} />
            </Field>
            <Field label="EOL Date">
              <Input type="date" value={form.eolDate} onChange={(e) => setForm({ ...form, eolDate: e.target.value })} />
            </Field>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAssetModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Aset"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah / Edit Lisensi */}
      <Modal
        open={licenseModalOpen}
        onClose={() => {
          setLicenseModalOpen(false);
          setEditingLicenseId(null);
        }}
        title={editingLicenseId ? `Edit Lisensi — ${licForm.name}` : "Tambah Lisensi Infrastruktur"}
      >
        <form onSubmit={submitLicense} className="space-y-3">
          <Field label="Nama Lisensi" required>
            <Input required value={licForm.name} onChange={(e) => setLicForm({ ...licForm, name: e.target.value })} placeholder="FortiGuard UTM Bundle 1Y" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vendor" required>
              <Input required value={licForm.vendor} onChange={(e) => setLicForm({ ...licForm, vendor: e.target.value })} placeholder="Fortinet" />
            </Field>
            <Field label="Qty">
              <Input type="number" min={1} value={licForm.quantity} onChange={(e) => setLicForm({ ...licForm, quantity: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Aset Terkait">
              <Select value={licForm.assetId} onChange={(e) => setLicForm({ ...licForm, assetId: e.target.value })}>
                <option value="">— Opsional —</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
              </Select>
            </Field>
            <Field label="Tanggal Kadaluarsa">
              <Input type="date" value={licForm.expiryDate} onChange={(e) => setLicForm({ ...licForm, expiryDate: e.target.value })} />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLicenseModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Lisensi"}</Button>
          </div>
        </form>
      </Modal>
      {/* Modal Detail Aset 360° */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailAsset ? `${detailAsset.assetTag} — ${detailAsset.name}` : "Detail Aset 360°"}
        description="Relasi lengkap CMDB: lokasi Rack, spesifikasi, IPAM, Hosted VMs, Lisensi, dan Aplikasi."
        maxWidth="max-w-2xl"
      >
        {loadingDetail || !detailAsset ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Memuat relasi aset...
          </p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">{detailAsset.category.replaceAll("_", " ")}</Badge>
              <StatusBadge status={detailAsset.status} />
              <StatusBadge status={detailAsset.environment} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div><span className="text-slate-500 dark:text-slate-400">Hostname:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{detailAsset.hostname || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Serial Number:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{detailAsset.serialNumber || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Vendor / Model:</span> <strong className="text-slate-900 dark:text-slate-100">{[detailAsset.vendor, detailAsset.model].filter(Boolean).join(" ") || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Lokasi / Rack:</span> <strong className="text-slate-900 dark:text-slate-100">{detailAsset.site?.code || "—"}{detailAsset.rack ? ` / ${detailAsset.rack.code}${detailAsset.uStart ? ` (U${detailAsset.uStart}, ${detailAsset.uHeight || 1}U)` : ""}` : ""}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Garansi:</span> <strong className="text-slate-900 dark:text-slate-100">{formatDateId(detailAsset.warrantyExpiry)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">EOL Date:</span> <strong className="text-slate-900 dark:text-slate-100">{formatDateId(detailAsset.eolDate)}</strong></div>
            </div>

            {detailAsset.physicalServer && (
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="mb-1.5 font-semibold text-slate-900 dark:text-slate-100">Physical Server Spec</div>
                <div className="font-mono-code text-slate-700 dark:text-slate-300">
                  {detailAsset.physicalServer.cpuCoresTotal ?? "—"} Cores • {detailAsset.physicalServer.ramTotalGb ?? "—"} GB RAM • {detailAsset.physicalServer.storageTotalGb ?? "—"} GB Storage
                </div>
                <div className="mt-1 text-slate-500 dark:text-slate-400">
                  Hypervisor: {detailAsset.physicalServer.hypervisorType || "Baremetal"} • Mgmt: {detailAsset.physicalServer.mgmtInterface || "—"}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">IP Allocations ({detailAsset.ipAllocations.length})</div>
                {detailAsset.ipAllocations.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Belum ada IP tertaut.</p>
                ) : (
                  detailAsset.ipAllocations.map((ip) => (
                    <Link
                      key={ip.id}
                      href={`/ipam?subnetId=${encodeURIComponent(ip.subnet.id)}`}
                      onClick={() => setDetailOpen(false)}
                      className="flex items-center justify-between rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="font-mono-code font-medium text-sky-700 dark:text-sky-400">{ip.ipAddress}</span>
                      <span className="text-slate-500 dark:text-slate-400">{ip.role}</span>
                    </Link>
                  ))
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Hosted VMs ({detailAsset.hostedVms.length})</div>
                {detailAsset.hostedVms.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Tidak ada VM yang di-host.</p>
                ) : (
                  detailAsset.hostedVms.map((vm) => (
                    <Link
                      key={vm.id}
                      href={`/vms?q=${encodeURIComponent(vm.name)}`}
                      onClick={() => setDetailOpen(false)}
                      className="flex items-center justify-between rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="font-medium text-sky-700 dark:text-sky-400">{vm.name}</span>
                      <span className="font-mono-code text-slate-500 dark:text-slate-400">{vm.vcpu}v / {vm.ramGb}GB</span>
                    </Link>
                  ))
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Lisensi ({detailAsset.licenses.length})</div>
                {detailAsset.licenses.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Belum ada lisensi tertaut.</p>
                ) : (
                  detailAsset.licenses.map((l) => (
                    <div key={l.id} className="flex items-center justify-between">
                      <span className="text-slate-800 dark:text-slate-200">{l.name}</span>
                      <span className="font-mono-code text-slate-500 dark:text-slate-400">{formatDateId(l.expiryDate)}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Aplikasi ({detailAsset.applicationHosts.length})</div>
                {detailAsset.applicationHosts.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Belum ada aplikasi tertaut.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {detailAsset.applicationHosts.map((ah) => (
                      <Badge key={ah.application.id} tone="purple">
                        {ah.application.code} — {ah.application.name}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title={confirmDelete?.type === "asset" ? "Nonaktifkan / Hapus Aset" : "Hapus Lisensi"}
        message={
          confirmDelete?.type === "asset"
            ? `Nonaktifkan / hapus aset ${confirmDelete.label} (soft delete)?`
            : `Yakin ingin menghapus lisensi "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel="Hapus"
        loading={deleting}
      />
    </div>
  );
}
