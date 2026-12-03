"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Pencil, Plus, Server, Trash2 } from "lucide-react";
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
  useToast,
} from "@/components/ui/primitives";

export interface SiteRow {
  id: string;
  code: string;
  name: string;
  type: string;
  address: string | null;
  picName: string | null;
  picContact: string | null;
  _count: { racks: number; assets: number; subnets: number };
}

export interface RackAssetSlot {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  status: string;
  uStart: number | null;
  uHeight: number | null;
  vendor: string | null;
  model: string | null;
}

export interface RackRow {
  id: string;
  siteId: string;
  code: string;
  name: string;
  totalUnits: number;
  powerCapKw: string | null;
  locationRow: string | null;
  site: { id: string; code: string; name: string };
  assets: RackAssetSlot[];
}

const CATEGORY_COLORS: Record<string, string> = {
  PHYSICAL_SERVER: "bg-slate-900 text-white border-slate-700",
  FIREWALL: "bg-red-600 text-white border-red-700",
  SWITCH: "bg-sky-600 text-white border-sky-700",
  ROUTER: "bg-indigo-600 text-white border-indigo-700",
  STORAGE: "bg-emerald-600 text-white border-emerald-700",
  UPS: "bg-amber-500 text-slate-950 border-amber-600",
  OTHER: "bg-slate-600 text-white border-slate-700",
};

function RackElevation({ rack }: { rack: RackRow }) {
  const units = Array.from({ length: rack.totalUnits }, (_, i) => rack.totalUnits - i);
  const slotMap = new Map<number, { asset: RackAssetSlot; isTop: boolean; span: number }>();

  for (const asset of rack.assets) {
    if (asset.uStart == null || asset.uHeight == null) continue;
    const topU = asset.uStart + asset.uHeight - 1;
    for (let u = asset.uStart; u <= topU; u++) {
      slotMap.set(u, { asset, isTop: u === topU, span: asset.uHeight });
    }
  }

  const usedU = slotMap.size;
  const utilPct = Math.round((usedU / rack.totalUnits) * 100);

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Rack Elevation — {rack.code} ({rack.name})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Site: {rack.site.code} • Kapasitas: {usedU}/{rack.totalUnits}U terpakai ({utilPct}%)
            {rack.powerCapKw ? ` • Daya: ${rack.powerCapKw} kW` : ""}
          </p>
        </div>
        <Badge tone={utilPct >= 85 ? "red" : utilPct >= 65 ? "amber" : "green"}>
          {rack.totalUnits - usedU}U Kosong
        </Badge>
      </div>

      <div className="rounded-lg border-2 border-slate-800 bg-slate-950 p-2">
        <div className="space-y-0.5">
          {units.map((u) => {
            const entry = slotMap.get(u);
            if (entry && !entry.isTop) return null;
            if (entry && entry.isTop) {
              const colorClass =
                CATEGORY_COLORS[entry.asset.category] || CATEGORY_COLORS.OTHER;
              return (
                <div key={u} className="flex items-stretch gap-1.5">
                  <div className="flex w-9 shrink-0 flex-col justify-between py-0.5 text-right font-mono-code text-[10px] text-slate-400">
                    <span>U{u}</span>
                    {entry.span > 1 && <span>U{entry.asset.uStart}</span>}
                  </div>
                  <div
                    style={{ minHeight: `${entry.span * 24}px` }}
                    className={`flex flex-1 items-center justify-between rounded border px-2.5 py-1 text-xs ${colorClass}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Server className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      <span className="truncate font-semibold">{entry.asset.name}</span>
                      <span className="font-mono-code text-[10px] opacity-80">
                        {entry.asset.assetTag}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono-code text-[10px] opacity-90">
                      {entry.asset.category.replace("_", " ")} • {entry.span}U
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div key={u} className="flex items-center gap-1.5">
                <span className="w-9 shrink-0 text-right font-mono-code text-[10px] text-slate-500">
                  U{u}
                </span>
                <div className="h-5 flex-1 rounded-xs border border-slate-800/80 bg-slate-900/60 px-2 text-[10px] leading-5 text-slate-600 dark:text-slate-400">
                  — kosong —
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

export function SitesRacksClient({
  sites,
  racks,
  canWrite,
}: {
  sites: SiteRow[];
  racks: RackRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selectedRackId, setSelectedRackId] = useState<string>(racks[0]?.id ?? "");
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [rackModalOpen, setRackModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "site" | "rack";
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [siteForm, setSiteForm] = useState({
    code: "",
    name: "",
    type: "ON_PREMISE_DC",
    address: "",
    picName: "",
    picContact: "",
  });

  const [rackForm, setRackForm] = useState({
    siteId: sites[0]?.id ?? "",
    code: "",
    name: "",
    totalUnits: "42",
    powerCapKw: "",
    locationRow: "",
  });

  const selectedRack = racks.find((r) => r.id === selectedRackId) || racks[0] || null;

  async function submitSite(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingSiteId);
      const res = await fetch(isEdit ? `/api/v1/sites/${editingSiteId}` : "/api/v1/sites", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(siteForm),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui site." : "Gagal menambah site."));
        return;
      }
      setSiteModalOpen(false);
      setEditingSiteId(null);
      setSiteForm({ code: "", name: "", type: "ON_PREMISE_DC", address: "", picName: "", picContact: "" });
      toast.success(isEdit ? `Site "${siteForm.name}" diperbarui.` : `Site "${siteForm.name}" ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitRack(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/racks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rackForm,
          totalUnits: Number(rackForm.totalUnits),
          powerCapKw: rackForm.powerCapKw ? Number(rackForm.powerCapKw) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah rack.");
        return;
      }
      setRackModalOpen(false);
      setRackForm({ siteId: sites[0]?.id ?? "", code: "", name: "", totalUnits: "42", powerCapKw: "", locationRow: "" });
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
        confirmDelete.type === "site"
          ? `/api/v1/sites/${confirmDelete.id}`
          : `/api/v1/racks/${confirmDelete.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json();
        toast.error(json.error?.message || `Gagal menghapus ${confirmDelete.type}.`);
        return;
      }
      toast.success(
        `${confirmDelete.type === "site" ? "Site" : "Rack"} "${confirmDelete.name}" berhasil dihapus.`
      );
      if (confirmDelete.type === "rack" && selectedRackId === confirmDelete.id) {
        setSelectedRackId("");
      }
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Site / Data Center &amp; Rack Elevation
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pemetaan lokasi fisik, kapasitas rack U, dan visualisasi perangkat terpasang.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => { setError(null); setSiteModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Tambah Site
            </Button>
            <Button
              disabled={sites.length === 0}
              onClick={() => {
                setError(null);
                setRackForm((f) => ({ ...f, siteId: f.siteId || sites[0]?.id || "" }));
                setRackModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Tambah Rack
            </Button>
          </div>
        )}
      </div>

      {/* Sites List */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sites.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3">
            <EmptyState
              title="Belum ada Site / Data Center"
              description="Tambahkan lokasi Data Center atau Ruang Server pertama untuk mulai memetakan Rack dan Aset."
            />
          </div>
        ) : (
          sites.map((site) => (
            <Card key={site.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-slate-500" />
                  <div>
                    <span className="font-mono-code text-xs font-bold text-slate-900 dark:text-slate-100">
                      {site.code}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{site.name}</h3>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge tone="blue">{site.type.replaceAll("_", " ")}</Badge>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setEditingSiteId(site.id);
                          setSiteForm({
                            code: site.code,
                            name: site.name,
                            type: site.type,
                            address: site.address || "",
                            picName: site.picName || "",
                            picContact: site.picContact || "",
                          });
                          setSiteModalOpen(true);
                        }}
                        className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                        title="Edit Site"
                        aria-label={`Edit site ${site.code} ${site.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ type: "site", id: site.id, name: site.name })}
                        className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                        title="Hapus Site"
                        aria-label={`Hapus site ${site.code} ${site.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {site.address && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{site.address}</p>}
              <div className="mt-3 flex items-center gap-4 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs text-slate-600 dark:text-slate-400">
                <span><strong>{site._count.racks}</strong> Rack</span>
                <span><strong>{site._count.assets}</strong> Aset</span>
                <span><strong>{site._count.subnets}</strong> Subnet</span>
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Racks & Elevation */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Daftar Rack ({racks.length})</h2>
          {racks.length === 0 ? (
            <EmptyState
              title="Belum ada Rack"
              description="Buat Rack di dalam Site untuk melihat visualisasi slot U."
            />
          ) : (
            racks.map((r) => {
              const active = selectedRack?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRackId(r.id)}
                  className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-xs font-bold">
                      {r.site.code} / {r.code}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                        {r.totalUnits}U • {r.assets.length} perangkat
                      </span>
                      {canWrite && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({ type: "rack", id: r.id, name: `${r.site.code}/${r.code}` });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              setConfirmDelete({ type: "rack", id: r.id, name: `${r.site.code}/${r.code}` });
                            }
                          }}
                          className="rounded p-1 hover:bg-red-500/20 hover:text-red-500"
                          title="Hapus Rack"
                          aria-label={`Hapus rack ${r.code}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold">{r.name}</div>
                  {r.locationRow && (
                    <div className={`mt-1 text-xs ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                      {r.locationRow}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {selectedRack ? (
            <div className="space-y-4">
              <RackElevation rack={selectedRack} />
              {selectedRack.assets.length > 0 && (
                <Card className="p-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                    Perangkat di {selectedRack.code}
                  </h4>
                  <div className="space-y-1.5">
                    {selectedRack.assets.map((a) => (
                      <div key={a.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{a.name}</span>
                          <span className="ml-2 font-mono-code text-slate-500">{a.assetTag}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-code text-slate-600 dark:text-slate-400">
                            {a.uStart ? `U${a.uStart} (${a.uHeight || 1}U)` : "Unmounted"}
                          </span>
                          <StatusBadge status={a.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          ) : (
            <EmptyState
              title="Pilih Rack"
              description="Klik salah satu Rack di sebelah kiri untuk menampilkan visualisasi Rack Elevation."
            />
          )}
        </div>
      </div>

      {/* Modal Site */}
      <Modal
        open={siteModalOpen}
        onClose={() => {
          setSiteModalOpen(false);
          setEditingSiteId(null);
        }}
        title={editingSiteId ? `Edit Site — ${siteForm.code}` : "Tambah Site / Data Center"}
      >
        <form onSubmit={submitSite} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kode Site" required>
              <Input required value={siteForm.code} onChange={(e) => setSiteForm({ ...siteForm, code: e.target.value })} placeholder="DC-JKT-01" />
            </Field>
            <Field label="Tipe Lokasi" required>
              <Select value={siteForm.type} onChange={(e) => setSiteForm({ ...siteForm, type: e.target.value })}>
                <option value="ON_PREMISE_DC">On-Premise DC</option>
                <option value="SERVER_ROOM">Server Room</option>
                <option value="COLOCATION">Colocation</option>
                <option value="BRANCH_OFFICE">Branch Office</option>
                <option value="CLOUD_REGION">Cloud Region</option>
              </Select>
            </Field>
          </div>
          <Field label="Nama Site" required>
            <Input required value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} placeholder="Data Center Pusat Jakarta" />
          </Field>
          <Field label="Alamat">
            <Input value={siteForm.address} onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })} placeholder="Gedung HQ Lt. 3" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="PIC Lokasi">
              <Input value={siteForm.picName} onChange={(e) => setSiteForm({ ...siteForm, picName: e.target.value })} />
            </Field>
            <Field label="Kontak PIC">
              <Input value={siteForm.picContact} onChange={(e) => setSiteForm({ ...siteForm, picContact: e.target.value })} />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSiteModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Site"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Rack */}
      <Modal open={rackModalOpen} onClose={() => setRackModalOpen(false)} title="Tambah Rack Baru">
        <form onSubmit={submitRack} className="space-y-3">
          <Field label="Site" required>
            <Select required value={rackForm.siteId} onChange={(e) => setRackForm({ ...rackForm, siteId: e.target.value })}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kode Rack" required>
              <Input required value={rackForm.code} onChange={(e) => setRackForm({ ...rackForm, code: e.target.value })} placeholder="RACK-A01" />
            </Field>
            <Field label="Tinggi (Total U)" required>
              <Input type="number" min={4} max={60} required value={rackForm.totalUnits} onChange={(e) => setRackForm({ ...rackForm, totalUnits: e.target.value })} />
            </Field>
          </div>
          <Field label="Nama Rack" required>
            <Input required value={rackForm.name} onChange={(e) => setRackForm({ ...rackForm, name: e.target.value })} placeholder="Core Compute & Firewall" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Baris / Posisi">
              <Input value={rackForm.locationRow} onChange={(e) => setRackForm({ ...rackForm, locationRow: e.target.value })} placeholder="Row A - Bay 1" />
            </Field>
            <Field label="Kapasitas Daya (kW)">
              <Input type="number" step="0.1" value={rackForm.powerCapKw} onChange={(e) => setRackForm({ ...rackForm, powerCapKw: e.target.value })} placeholder="6.5" />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRackModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Rack"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title={confirmDelete?.type === "site" ? "Hapus Site" : "Hapus Rack"}
        message={
          confirmDelete?.type === "site"
            ? `Hapus Site "${confirmDelete.name}"? Pastikan tidak ada Rack di dalamnya.`
            : `Hapus Rack "${confirmDelete?.name ?? ""}"? Pastikan tidak ada Aset terpasang di dalamnya.`
        }
        confirmLabel={confirmDelete?.type === "site" ? "Hapus Site" : "Hapus Rack"}
        loading={deleting}
      />
    </div>
  );
}
