"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cpu, Eye, KeyRound, Pencil, Plus, Printer, QrCode, Sparkles, Trash2 } from "lucide-react";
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
import {
  LabelPrintModal,
  type LabelPrintableAsset,
} from "@/components/assets/label-print-modal";

const COMPONENT_SET = new Set([
  "COMPONENT_RAM",
  "COMPONENT_STORAGE",
  "COMPONENT_NIC_SFP",
  "COMPONENT_PSU",
  "COMPONENT_CPU",
]);

function isComp(category: string): boolean {
  return COMPONENT_SET.has(category);
}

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
  parentAssetId: string | null;
  parentAsset: { id: string; assetTag: string; name: string } | null;
  componentSpec: Record<string, unknown> | null;
  labelRequirePassword: boolean;
  hasCustomLabelPassword: boolean;
  site: { id: string; code: string; name: string } | null;
  rack: { id: string; code: string; name: string } | null;
  physicalServer: {
    cpuCoresTotal: number | null;
    ramTotalGb: number | null;
    storageTotalGb: number | null;
    hypervisorType: string | null;
  } | null;
  ipAllocations: Array<{ id: string; ipAddress: string; role: string }>;
  _count: { hostedVms: number; licenses: number; components: number };
}

export interface LicenseRow {
  id: string;
  name: string;
  vendor: string;
  category: string;
  version: string | null;
  licenseType: string | null;
  quantity: number;
  seatsUsed: number | null;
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
  labelRequirePassword: boolean;
  hasCustomLabelPassword: boolean;
  site: { code: string; name: string } | null;
  rack: { code: string; name: string } | null;
  parentAsset: { id: string; assetTag: string; name: string; category: string } | null;
  components: Array<{
    id: string;
    assetTag: string;
    name: string;
    category: string;
    status: string;
    vendor: string | null;
    model: string | null;
    serialNumber: string | null;
    componentSpec: Record<string, unknown> | null;
  }>;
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
  licenses: Array<{ id: string; name: string; vendor: string; version: string | null; expiryDate: string | null }>;
  applicationHosts: Array<{
    application: { id: string; code: string; name: string; criticality: string };
  }>;
  credentialLinks: Array<{
    credential: { id: string; title: string; type: string; username: string | null; environment: string };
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
  parentAssetId: "",
  specCapacity: "",
  specMediaType: "",
  specSlot: "",
  labelRequirePassword: true,
  labelPassword: "",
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
  category: "LICENSE",
  version: "",
  licenseType: "Subscription",
  quantity: "1",
  seatsUsed: "",
  assetId: "",
  expiryDate: "",
  poNumber: "",
};

function formatCompSpec(spec: Record<string, unknown> | null): string {
  if (!spec) return "—";
  const parts = [
    spec.capacity ? String(spec.capacity) : null,
    spec.mediaType ? String(spec.mediaType) : null,
    spec.slot ? `Slot: ${String(spec.slot)}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" • ") : "—";
}

export function AssetsClient({
  assets,
  licenses,
  sites,
  racks,
  companyName,
  canWrite,
  initialSearch = "",
  initialTab = "assets",
}: {
  assets: AssetRow[];
  licenses: LicenseRow[];
  sites: Array<{ id: string; code: string; name: string }>;
  racks: Array<{ id: string; siteId: string; code: string; name: string; totalUnits: number }>;
  companyName: string;
  canWrite: boolean;
  initialSearch?: string;
  initialTab?: "assets" | "components" | "licenses";
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"assets" | "components" | "licenses">(initialTab);
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [editingLicenseId, setEditingLicenseId] = useState<string | null>(null);
  const [detailAsset, setDetailAsset] = useState<AssetDetail360 | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [generatingTag, setGeneratingTag] = useState(false);

  // Batch Label Printing
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printItems, setPrintItems] = useState<LabelPrintableAsset[]>([]);
  const [printOpen, setPrintOpen] = useState(false);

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

  const physicalDevices = useMemo(() => assets.filter((a) => !isComp(a.category)), [assets]);
  const componentAssets = useMemo(() => assets.filter((a) => isComp(a.category)), [assets]);

  const activeList = tab === "components" ? componentAssets : physicalDevices;

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeList.filter((a) => {
      if (categoryFilter && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q) ||
        (a.hostname?.toLowerCase().includes(q) ?? false) ||
        (a.serialNumber?.toLowerCase().includes(q) ?? false) ||
        (a.vendor?.toLowerCase().includes(q) ?? false) ||
        (a.parentAsset?.assetTag.toLowerCase().includes(q) ?? false)
      );
    });
  }, [activeList, search, categoryFilter]);

  const racksForSite = useMemo(
    () => (form.siteId ? racks.filter((r) => r.siteId === form.siteId) : racks),
    [racks, form.siteId]
  );

  function toPrintable(a: AssetRow): LabelPrintableAsset {
    return {
      id: a.id,
      assetTag: a.assetTag,
      name: a.name,
      category: a.category,
      siteCode: a.site?.code,
      rackCode: a.rack?.code,
      uStart: a.uStart,
      serialNumber: a.serialNumber,
    };
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function openBatchPrint() {
    const chosen = assets.filter((a) => selectedIds.includes(a.id)).map(toPrintable);
    if (chosen.length === 0) {
      toast.info("Pilih minimal 1 aset untuk mencetak label A4.");
      return;
    }
    setPrintItems(chosen);
    setPrintOpen(true);
  }

  async function autoGenerateTag(cat: string) {
    setGeneratingTag(true);
    try {
      const res = await fetch(`/api/v1/assets/next-tag?category=${encodeURIComponent(cat)}`);
      if (!res.ok) {
        toast.error("Gagal generate Asset Tag otomatis.");
        return;
      }
      const json = await res.json();
      setForm((prev) => ({ ...prev, assetTag: json.data.assetTag }));
    } finally {
      setGeneratingTag(false);
    }
  }

  function openCreateAsset(defaultCategory = "PHYSICAL_SERVER") {
    setError(null);
    setEditingAssetId(null);
    setForm({
      ...INITIAL_ASSET_FORM,
      category: defaultCategory,
      status: isComp(defaultCategory) ? "SPARE" : "ACTIVE",
    });
    setAssetModalOpen(true);
    autoGenerateTag(defaultCategory);
  }

  function openEditAsset(a: AssetRow) {
    setError(null);
    setEditingAssetId(a.id);
    const spec = a.componentSpec || {};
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
      parentAssetId: a.parentAssetId || "",
      specCapacity: spec.capacity ? String(spec.capacity) : "",
      specMediaType: spec.mediaType ? String(spec.mediaType) : "",
      specSlot: spec.slot ? String(spec.slot) : "",
      labelRequirePassword: a.labelRequirePassword,
      labelPassword: "",
      cpuModel: "",
      cpuCoresTotal: a.physicalServer?.cpuCoresTotal != null ? String(a.physicalServer.cpuCoresTotal) : "",
      ramTotalGb: a.physicalServer?.ramTotalGb != null ? String(a.physicalServer.ramTotalGb) : "",
      storageTotalGb: a.physicalServer?.storageTotalGb != null ? String(a.physicalServer.storageTotalGb) : "",
      hypervisorType: a.physicalServer?.hypervisorType || "Proxmox VE",
      mgmtInterface: "iDRAC",
    });
    setAssetModalOpen(true);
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

  async function submitAsset(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const compMode = isComp(form.category);
      const componentSpec =
        compMode && (form.specCapacity || form.specMediaType || form.specSlot)
          ? {
              ...(form.specCapacity ? { capacity: form.specCapacity } : {}),
              ...(form.specMediaType ? { mediaType: form.specMediaType } : {}),
              ...(form.specSlot ? { slot: form.specSlot } : {}),
            }
          : null;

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
        rackId: compMode ? null : form.rackId || null,
        uStart: compMode ? null : form.uStart ? Number(form.uStart) : null,
        uHeight: compMode ? null : form.rackId && form.uStart ? Number(form.uHeight || 1) : null,
        parentAssetId: compMode ? form.parentAssetId || null : null,
        componentSpec,
        labelRequirePassword: form.labelRequirePassword,
        ...(form.labelPassword ? { labelPassword: form.labelPassword } : {}),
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

  function openEditLicense(l: LicenseRow) {
    setError(null);
    setEditingLicenseId(l.id);
    setLicForm({
      name: l.name,
      vendor: l.vendor,
      category: l.category || "LICENSE",
      version: l.version || "",
      licenseType: l.licenseType || "Subscription",
      quantity: String(l.quantity),
      seatsUsed: l.seatsUsed != null ? String(l.seatsUsed) : "",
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
            version: licForm.version || null,
            quantity: Number(licForm.quantity),
            seatsUsed: licForm.seatsUsed ? Number(licForm.seatsUsed) : null,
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
      toast.success(isEdit ? `Software/Lisensi "${licForm.name}" diperbarui.` : `Software/Lisensi "${licForm.name}" ditambahkan.`);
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
            Manajemen Aset, Komponen &amp; Software / Lisensi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventaris device fisik, komponen RAM/SSD/PSU/NIC, software &amp; lisensi, auto-generate Asset Tag, serta cetak label A4 QR + Barcode.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <Button variant="secondary" onClick={openBatchPrint}>
              <Printer className="h-4 w-4" aria-hidden="true" /> Cetak Label A4 ({selectedIds.length})
            </Button>
          )}
          {canWrite && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null);
                  setEditingLicenseId(null);
                  setLicForm(INITIAL_LICENSE_FORM);
                  setLicenseModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" /> Software / Lisensi
              </Button>
              <Button
                variant="secondary"
                onClick={() => openCreateAsset("COMPONENT_RAM")}
              >
                <Cpu className="h-4 w-4" aria-hidden="true" /> Komponen (RAM/SSD)
              </Button>
              <Button onClick={() => openCreateAsset("PHYSICAL_SERVER")}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Device
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        ariaLabel="Tab manajemen aset"
        value={tab}
        onChange={(v) => {
          setTab(v);
          setCategoryFilter("");
        }}
        items={[
          { value: "assets", label: "Device Fisik", count: physicalDevices.length },
          { value: "components", label: "Komponen (RAM / SSD / PSU)", count: componentAssets.length },
          { value: "licenses", label: "Software & Lisensi", count: licenses.length },
        ]}
      />

      {tab !== "licenses" ? (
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
            <div className="w-full sm:w-56">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori aset"
              >
                <option value="">Semua Kategori</option>
                {tab === "assets" ? (
                  <>
                    <option value="PHYSICAL_SERVER">Physical Server</option>
                    <option value="FIREWALL">Firewall</option>
                    <option value="SWITCH">Switch</option>
                    <option value="ROUTER">Router</option>
                    <option value="ACCESS_POINT">Access Point</option>
                    <option value="STORAGE">Storage (SAN/NAS)</option>
                    <option value="UPS">UPS</option>
                    <option value="KVM">KVM</option>
                    <option value="LOAD_BALANCER">Load Balancer</option>
                    <option value="WORKSTATION">Workstation / Laptop</option>
                    <option value="PERIPHERAL">Peripheral</option>
                    <option value="OTHER">Lainnya</option>
                  </>
                ) : (
                  <>
                    <option value="COMPONENT_RAM">RAM</option>
                    <option value="COMPONENT_STORAGE">SSD / NVMe / HDD</option>
                    <option value="COMPONENT_NIC_SFP">NIC / SFP+</option>
                    <option value="COMPONENT_PSU">PSU</option>
                    <option value="COMPONENT_CPU">CPU</option>
                  </>
                )}
              </Select>
            </div>
          </div>

          {filteredAssets.length === 0 ? (
            <EmptyState
              title={tab === "components" ? "Belum ada Komponen (RAM / SSD / PSU)" : "Belum ada Device Fisik"}
              description={
                tab === "components"
                  ? "Catat modul RAM, SSD/NVMe, HDD, NIC, atau PSU sebagai stok spare atau dipasang ke server fisik."
                  : "Tambahkan Physical Server, Firewall, Switch, Router, Storage, atau UPS."
              }
            />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="w-8 px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua aset untuk cetak label"
                        checked={
                          filteredAssets.length > 0 &&
                          filteredAssets.every((a) => selectedIds.includes(a.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds((prev) =>
                              Array.from(new Set([...prev, ...filteredAssets.map((a) => a.id)]))
                            );
                          } else {
                            const visible = new Set(filteredAssets.map((a) => a.id));
                            setSelectedIds((prev) => prev.filter((id) => !visible.has(id)));
                          }
                        }}
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold">Asset Tag / Nama</th>
                    <th className="px-4 py-3 font-semibold">Kategori</th>
                    <th className="px-4 py-3 font-semibold">
                      {tab === "components" ? "Terpasang di / Lokasi" : "Lokasi / Rack"}
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      {tab === "components" ? "Spesifikasi Komponen" : "IP & Komponen"}
                    </th>
                    <th className="px-4 py-3 font-semibold">Garansi / EOL</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${a.assetTag}`}
                          checked={selectedIds.includes(a.id)}
                          onChange={() => toggleSelect(a.id)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openAssetDetail360(a.id)}
                          className={`text-left hover:underline cursor-pointer ${FOCUS_RING_CLASS} rounded`}
                        >
                          <div className="font-mono-code font-semibold text-slate-900 dark:text-slate-100">
                            {a.assetTag}
                          </div>
                          <div className="font-medium text-slate-800 dark:text-slate-200">{a.name}</div>
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {[a.vendor, a.model, a.serialNumber ? `SN: ${a.serialNumber}` : null]
                            .filter(Boolean)
                            .join(" • ") || "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="neutral">{a.category.replace("COMPONENT_", "").replaceAll("_", " ")}</Badge>
                        <div className="mt-1"><StatusBadge status={a.environment} /></div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {tab === "components" ? (
                          a.parentAsset ? (
                            <div>
                              <span className="font-mono-code font-semibold text-sky-700 dark:text-sky-400">
                                {a.parentAsset.assetTag}
                              </span>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {a.parentAsset.name}
                              </div>
                            </div>
                          ) : (
                            <Badge tone="neutral">Stok / Spare</Badge>
                          )
                        ) : (
                          <>
                            {a.site ? `${a.site.code}` : "—"}
                            {a.rack && (
                              <div className="font-mono-code text-[11px] text-slate-500 dark:text-slate-400">
                                {a.rack.code} {a.uStart ? `• U${a.uStart} (${a.uHeight || 1}U)` : ""}
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {tab === "components" ? (
                          <span className="font-mono-code text-[11px]">{formatCompSpec(a.componentSpec)}</span>
                        ) : (
                          <div className="space-y-0.5">
                            {a.ipAllocations.map((ip) => (
                              <div key={ip.id} className="font-mono-code text-[11px] text-slate-800 dark:text-slate-200">
                                {ip.ipAddress}
                              </div>
                            ))}
                            {a._count.components > 0 && (
                              <Badge tone="blue">{a._count.components} Komponen</Badge>
                            )}
                            {a.ipAllocations.length === 0 && a._count.components === 0 && (
                              <span className="text-slate-500 dark:text-slate-400">—</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <div>W: {formatDateId(a.warrantyExpiry)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">EOL: {formatDateId(a.eolDate)}</div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPrintItems([toPrintable(a)]);
                              setPrintOpen(true);
                            }}
                            className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                            title="Cetak Label QR + Barcode (A4)"
                            aria-label={`Cetak label ${a.assetTag}`}
                          >
                            <QrCode className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openAssetDetail360(a.id)}
                            className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                            title="Lihat Detail 360°"
                            aria-label={`Lihat detail aset ${a.assetTag}`}
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {canWrite && (
                            <>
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
                            </>
                          )}
                        </div>
                      </td>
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
                title="Belum ada Software & Lisensi"
                description="Catat software infrastruktur, OS license, VMware, FortiGuard, Windows Server, atau kontrak support hardware."
              />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nama Software / Lisensi</th>
                  <th className="px-4 py-3 font-semibold">Kategori &amp; Versi</th>
                  <th className="px-4 py-3 font-semibold">Vendor &amp; Tipe</th>
                  <th className="px-4 py-3 font-semibold">Seat / Qty</th>
                  <th className="px-4 py-3 font-semibold">Device Terkait</th>
                  <th className="px-4 py-3 font-semibold">Kadaluarsa</th>
                  {canWrite && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {licenses.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{l.name}</td>
                    <td className="px-4 py-3">
                      <Badge tone="blue">{l.category.replaceAll("_", " ")}</Badge>
                      {l.version && (
                        <span className="ml-1.5 font-mono-code text-[11px] text-slate-500 dark:text-slate-400">
                          v{l.version}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {l.vendor} • {l.licenseType || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono-code">
                      {l.seatsUsed != null ? `${l.seatsUsed} / ${l.quantity}` : l.quantity}
                    </td>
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
                            title="Edit Software/Lisensi"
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

      {/* Modal Tambah / Edit Aset & Komponen */}
      <Modal
        open={assetModalOpen}
        onClose={() => {
          setAssetModalOpen(false);
          setEditingAssetId(null);
        }}
        title={
          editingAssetId
            ? `Edit Aset — ${form.assetTag}`
            : isComp(form.category)
              ? "Tambah Komponen (RAM / SSD / PSU / NIC)"
              : "Tambah Device Fisik"
        }
        description="Auto-generate Asset Tag mengikuti prefix custom di Pengaturan. Label QR & Barcode siap dicetak ke kertas A4."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitAsset} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori" required>
              <Select
                value={form.category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setForm({ ...form, category: nextCat });
                  if (!editingAssetId) autoGenerateTag(nextCat);
                }}
              >
                <optgroup label="Device Fisik">
                  <option value="PHYSICAL_SERVER">Physical Server</option>
                  <option value="FIREWALL">Firewall</option>
                  <option value="SWITCH">Switch</option>
                  <option value="ROUTER">Router</option>
                  <option value="ACCESS_POINT">Access Point</option>
                  <option value="STORAGE">Storage (SAN/NAS)</option>
                  <option value="UPS">UPS</option>
                  <option value="KVM">KVM</option>
                  <option value="LOAD_BALANCER">Load Balancer</option>
                  <option value="WORKSTATION">Workstation / Laptop</option>
                  <option value="PERIPHERAL">Peripheral</option>
                  <option value="OTHER">Lainnya</option>
                </optgroup>
                <optgroup label="Komponen & Spare Part">
                  <option value="COMPONENT_RAM">Komponen — RAM</option>
                  <option value="COMPONENT_STORAGE">Komponen — SSD / NVMe / HDD</option>
                  <option value="COMPONENT_NIC_SFP">Komponen — NIC / SFP+</option>
                  <option value="COMPONENT_PSU">Komponen — PSU</option>
                  <option value="COMPONENT_CPU">Komponen — CPU</option>
                </optgroup>
              </Select>
            </Field>
            <Field label="Asset Tag" required>
              <div className="flex gap-1.5">
                <Input
                  required
                  value={form.assetTag}
                  onChange={(e) => setForm({ ...form, assetTag: e.target.value })}
                  placeholder="PPU-SRV-2026-0001"
                  className="font-mono-code"
                />
                {!editingAssetId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={generatingTag}
                    onClick={() => autoGenerateTag(form.category)}
                    title="Auto-Generate Asset Tag"
                    aria-label="Auto-Generate Asset Tag"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nama Perangkat / Komponen" required>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={isComp(form.category) ? "Samsung 64GB DDR5 ECC RDIMM" : "Proxmox Host 01"}
              />
            </Field>
            <Field label="Hostname (Opsional)">
              <Input value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} placeholder="pve-node-01.corp.local" />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Vendor">
              <Input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Dell / HPE / Samsung / Kingston" />
            </Field>
            <Field label="Model / Part Number">
              <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="PowerEdge R750 / PM9A3" />
            </Field>
            <Field label="Serial Number">
              <Input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            </Field>
          </div>

          {isComp(form.category) ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Spesifikasi Komponen &amp; Pemasangan ke Server
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Dipasang pada Device Fisik (Kosong = Stok Spare)">
                  <Select
                    value={form.parentAssetId}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        parentAssetId: e.target.value,
                        status: e.target.value ? "ACTIVE" : "SPARE",
                      })
                    }
                  >
                    <option value="">— Stok Gudang / Spare Part —</option>
                    {physicalDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.assetTag} — {d.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Kapasitas / Rating">
                  <Input
                    value={form.specCapacity}
                    onChange={(e) => setForm({ ...form, specCapacity: e.target.value })}
                    placeholder="64GB / 1.92TB / 800W / 25GbE"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Tipe / Media / Speed">
                  <Input
                    value={form.specMediaType}
                    onChange={(e) => setForm({ ...form, specMediaType: e.target.value })}
                    placeholder="DDR5-4800 ECC / NVMe U.2 / SAS 12G"
                  />
                </Field>
                <Field label="Slot / Bay">
                  <Input
                    value={form.specSlot}
                    onChange={(e) => setForm({ ...form, specSlot: e.target.value })}
                    placeholder="DIMM_A1 / Bay 0 / PSU 1"
                  />
                </Field>
              </div>
            </div>
          ) : (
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
          )}

          {form.category === "PHYSICAL_SERVER" && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Spesifikasi Physical Server</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Hypervisor / OS">
                  <Input value={form.hypervisorType} onChange={(e) => setForm({ ...form, hypervisorType: e.target.value })} placeholder="Proxmox VE 8.2 / ESXi 8" />
                </Field>
                <Field label="Out-of-Band Mgmt">
                  <Input value={form.mgmtInterface} onChange={(e) => setForm({ ...form, mgmtInterface: e.target.value })} placeholder="iDRAC 9 / iLO 6" />
                </Field>
              </div>
            </div>
          )}

          {/* Proteksi Password Label QR / Barcode */}
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2.5 dark:border-amber-800/60 dark:bg-amber-950/20">
            <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-200">
              <input
                type="checkbox"
                checked={form.labelRequirePassword}
                onChange={(e) => setForm({ ...form, labelRequirePassword: e.target.checked })}
              />
              Proteksi Password pada Scan QR &amp; Barcode Label
            </label>
            {form.labelRequirePassword && (
              <Field label="Password Khusus Aset Ini (Opsional — kosong = pakai Global Label Password di Settings)">
                <Input
                  type="password"
                  minLength={4}
                  value={form.labelPassword}
                  onChange={(e) => setForm({ ...form, labelPassword: e.target.value })}
                  placeholder="Kosongkan untuk menggunakan Global Label Password"
                />
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="SPARE">Spare / Gudang</option>
                <option value="STAGING">Staging</option>
                <option value="MAINTENANCE">Maintenance</option>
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

      {/* Modal Tambah / Edit Software & Lisensi */}
      <Modal
        open={licenseModalOpen}
        onClose={() => {
          setLicenseModalOpen(false);
          setEditingLicenseId(null);
        }}
        title={editingLicenseId ? `Edit Software / Lisensi — ${licForm.name}` : "Tambah Software / Lisensi"}
      >
        <form onSubmit={submitLicense} className="space-y-3">
          <Field label="Nama Software / Lisensi" required>
            <Input required value={licForm.name} onChange={(e) => setLicForm({ ...licForm, name: e.target.value })} placeholder="FortiGuard UTM / Windows Server 2022 / Veeam" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori">
              <Select value={licForm.category} onChange={(e) => setLicForm({ ...licForm, category: e.target.value })}>
                <option value="SOFTWARE">Software Infrastruktur</option>
                <option value="OS_LICENSE">OS / Hypervisor License</option>
                <option value="LICENSE">License Umum</option>
                <option value="SUBSCRIPTION">Subscription / SaaS</option>
                <option value="HARDWARE_SUPPORT">Hardware Support Contract</option>
                <option value="SSL_CERT">SSL / TLS Certificate</option>
              </Select>
            </Field>
            <Field label="Versi (Opsional)">
              <Input value={licForm.version} onChange={(e) => setLicForm({ ...licForm, version: e.target.value })} placeholder="2022 Datacenter / v8.2" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Vendor" required>
              <Input required value={licForm.vendor} onChange={(e) => setLicForm({ ...licForm, vendor: e.target.value })} placeholder="Microsoft / Fortinet" />
            </Field>
            <Field label="Total Qty / Seat">
              <Input type="number" min={1} value={licForm.quantity} onChange={(e) => setLicForm({ ...licForm, quantity: e.target.value })} />
            </Field>
            <Field label="Terpakai (Opsional)">
              <Input type="number" min={0} value={licForm.seatsUsed} onChange={(e) => setLicForm({ ...licForm, seatsUsed: e.target.value })} placeholder="0" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Device Terkait">
              <Select value={licForm.assetId} onChange={(e) => setLicForm({ ...licForm, assetId: e.target.value })}>
                <option value="">— Opsional —</option>
                {physicalDevices.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
              </Select>
            </Field>
            <Field label="Tanggal Kadaluarsa">
              <Input type="date" value={licForm.expiryDate} onChange={(e) => setLicForm({ ...licForm, expiryDate: e.target.value })} />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLicenseModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Aset 360° */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailAsset ? `${detailAsset.assetTag} — ${detailAsset.name}` : "Detail Aset 360°"}
        description="Relasi lengkap CMDB: lokasi Rack, komponen RAM/SSD/PSU, IPAM, Software/Lisensi, Aplikasi, dan Kredensial."
        maxWidth="max-w-2xl"
      >
        {loadingDetail || !detailAsset ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Memuat relasi aset...
          </p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral">{detailAsset.category.replace("COMPONENT_", "").replaceAll("_", " ")}</Badge>
                <StatusBadge status={detailAsset.status} />
                <StatusBadge status={detailAsset.environment} />
                {detailAsset.labelRequirePassword && <Badge tone="amber">Label Berpassword</Badge>}
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPrintItems([
                    {
                      id: detailAsset.id,
                      assetTag: detailAsset.assetTag,
                      name: detailAsset.name,
                      category: detailAsset.category,
                      siteCode: detailAsset.site?.code,
                      rackCode: detailAsset.rack?.code,
                      uStart: detailAsset.uStart,
                      serialNumber: detailAsset.serialNumber,
                    },
                  ]);
                  setPrintOpen(true);
                }}
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Cetak Label QR &amp; Barcode
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div><span className="text-slate-500 dark:text-slate-400">Hostname:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{detailAsset.hostname || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Serial Number:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{detailAsset.serialNumber || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Vendor / Model:</span> <strong className="text-slate-900 dark:text-slate-100">{[detailAsset.vendor, detailAsset.model].filter(Boolean).join(" ") || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Lokasi / Rack:</span> <strong className="text-slate-900 dark:text-slate-100">{detailAsset.site?.code || "—"}{detailAsset.rack ? ` / ${detailAsset.rack.code}${detailAsset.uStart ? ` (U${detailAsset.uStart}, ${detailAsset.uHeight || 1}U)` : ""}` : ""}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Garansi:</span> <strong className="text-slate-900 dark:text-slate-100">{formatDateId(detailAsset.warrantyExpiry)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">EOL Date:</span> <strong className="text-slate-900 dark:text-slate-100">{formatDateId(detailAsset.eolDate)}</strong></div>
            </div>

            {detailAsset.components.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" /> Komponen Terpasang ({detailAsset.components.length})
                </div>
                {detailAsset.components.map((c) => (
                  <div key={c.id} className="flex items-center justify-between border-t border-slate-100 pt-1.5 first:border-0 first:pt-0 dark:border-slate-800">
                    <div>
                      <span className="font-mono-code font-semibold text-slate-900 dark:text-slate-100">{c.assetTag}</span>
                      <span className="ml-2 text-slate-700 dark:text-slate-300">{c.name}</span>
                    </div>
                    <span className="font-mono-code text-[11px] text-slate-500 dark:text-slate-400">
                      {formatCompSpec(c.componentSpec)}
                    </span>
                  </div>
                ))}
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
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Kredensial Vault ({detailAsset.credentialLinks.length})
                </div>
                {detailAsset.credentialLinks.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Belum ada kredensial tertaut.</p>
                ) : (
                  detailAsset.credentialLinks.map((cl) => (
                    <Link
                      key={cl.credential.id}
                      href={`/vault?q=${encodeURIComponent(cl.credential.title)}`}
                      onClick={() => setDetailOpen(false)}
                      className="flex items-center justify-between rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="font-medium text-sky-700 dark:text-sky-400">{cl.credential.title}</span>
                      <span className="font-mono-code text-slate-500 dark:text-slate-400">{cl.credential.type}</span>
                    </Link>
                  ))
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Software &amp; Lisensi ({detailAsset.licenses.length})</div>
                {detailAsset.licenses.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">Belum ada lisensi tertaut.</p>
                ) : (
                  detailAsset.licenses.map((l) => (
                    <div key={l.id} className="flex items-center justify-between">
                      <span className="text-slate-800 dark:text-slate-200">{l.name} {l.version ? `v${l.version}` : ""}</span>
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

      <LabelPrintModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        items={printItems}
        companyName={companyName}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title={confirmDelete?.type === "asset" ? "Nonaktifkan / Hapus Aset" : "Hapus Software / Lisensi"}
        message={
          confirmDelete?.type === "asset"
            ? `Nonaktifkan / hapus aset ${confirmDelete.label} (soft delete)?`
            : `Yakin ingin menghapus "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel="Hapus"
        loading={deleting}
      />
    </div>
  );
}
