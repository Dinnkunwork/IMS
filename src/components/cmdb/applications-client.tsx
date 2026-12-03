"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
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

export interface AppRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  criticality: string;
  environment: string;
  url: string | null;
  ports: string | null;
  techStack: string | null;
  technicalPic: string | null;
  hosts: Array<{
    id: string;
    role: string | null;
    asset: { id: string; assetTag: string; name: string } | null;
    vm: { id: string; name: string; hostname: string | null } | null;
  }>;
}

const INITIAL_APP_FORM = {
  code: "",
  name: "",
  criticality: "HIGH",
  environment: "PRODUCTION",
  url: "",
  ports: "443",
  techStack: "",
  technicalPic: "",
  primaryVmId: "",
  primaryAssetId: "",
};

export function ApplicationsClient({
  applications,
  vms,
  assets,
  canWrite,
}: {
  applications: AppRow[];
  vms: Array<{ id: string; name: string }>;
  assets: Array<{ id: string; assetTag: string; name: string }>;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [envFilter, setEnvFilter] = useState("");
  const [critFilter, setCritFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState(INITIAL_APP_FORM);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (envFilter && a.environment !== envFilter) return false;
      if (critFilter && a.criticality !== critFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        (a.techStack?.toLowerCase().includes(q) ?? false) ||
        (a.url?.toLowerCase().includes(q) ?? false) ||
        (a.technicalPic?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [applications, search, envFilter, critFilter]);

  function openCreateApp() {
    setError(null);
    setEditingAppId(null);
    setForm(INITIAL_APP_FORM);
    setModalOpen(true);
  }

  function openEditApp(app: AppRow) {
    setError(null);
    setEditingAppId(app.id);
    const vmHost = app.hosts.find((h) => h.vm);
    const assetHost = app.hosts.find((h) => h.asset);
    setForm({
      code: app.code,
      name: app.name,
      criticality: app.criticality,
      environment: app.environment,
      url: app.url || "",
      ports: app.ports || "",
      techStack: app.techStack || "",
      technicalPic: app.technicalPic || "",
      primaryVmId: vmHost?.vm?.id || "",
      primaryAssetId: assetHost?.asset?.id || "",
    });
    setModalOpen(true);
  }

  async function submitApp(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const hosts: Array<{ vmId?: string; assetId?: string; role?: string }> = [];
      if (form.primaryVmId) hosts.push({ vmId: form.primaryVmId, role: "Primary VM" });
      if (form.primaryAssetId) hosts.push({ assetId: form.primaryAssetId, role: "Baremetal Host" });

      const isEdit = Boolean(editingAppId);
      const res = await fetch(isEdit ? `/api/v1/applications/${editingAppId}` : "/api/v1/applications", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: form.code,
          name: form.name,
          criticality: form.criticality,
          environment: form.environment,
          url: form.url || null,
          ports: form.ports || null,
          techStack: form.techStack || null,
          technicalPic: form.technicalPic || null,
          hosts,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui aplikasi." : "Gagal menambah aplikasi."));
        return;
      }
      setModalOpen(false);
      setEditingAppId(null);
      setForm(INITIAL_APP_FORM);
      toast.success(isEdit ? `Aplikasi "${form.name}" diperbarui.` : `Aplikasi "${form.name}" ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/applications/${confirmDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Gagal menghapus aplikasi.");
        return;
      }
      toast.success(`Aplikasi "${confirmDelete.name}" berhasil dihapus.`);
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
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Aplikasi &amp; Service</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Katalog layanan/aplikasi internal beserta host VM/Server, kritikalitas, dan PIC teknis.
          </p>
        </div>
        {canWrite && (
          <Button onClick={openCreateApp}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Aplikasi
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-full sm:w-72">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari aplikasi"
            placeholder="Cari kode, nama, tech stack, URL, PIC..."
          />
        </div>
        <div className="w-full sm:w-44">
          <Select value={envFilter} onChange={(e) => setEnvFilter(e.target.value)} aria-label="Filter environment">
            <option value="">Semua Env</option>
            <option value="PRODUCTION">Production</option>
            <option value="STAGING">Staging</option>
            <option value="DEVELOPMENT">Development</option>
            <option value="DR">DR</option>
          </Select>
        </div>
        <div className="w-full sm:w-44">
          <Select value={critFilter} onChange={(e) => setCritFilter(e.target.value)} aria-label="Filter kritikalitas">
            <option value="">Semua Kritikalitas</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </Select>
        </div>
      </div>

      {filteredApps.length === 0 ? (
        <EmptyState
          title={applications.length === 0 ? "Belum ada Aplikasi / Service" : "Tidak ada aplikasi cocok"}
          description={
            applications.length === 0
              ? "Daftarkan aplikasi perusahaan agar dapat ditautkan ke VM, Firewall Rules, Kredensial, dan Runbook."
              : "Ubah kata kunci atau filter environment/kritikalitas."
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredApps.map((app) => (
            <Card key={app.id} className="p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-code text-xs font-bold text-slate-500">{app.code}</span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{app.name}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusBadge status={app.criticality} />
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditApp(app)}
                          className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                          title="Edit Aplikasi"
                          aria-label={`Edit aplikasi ${app.code} ${app.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ id: app.id, name: app.name })}
                          className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                          title="Hapus Aplikasi"
                          aria-label={`Hapus aplikasi ${app.code} ${app.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <StatusBadge status={app.environment} />
                  {app.techStack && <Badge tone="neutral">{app.techStack}</Badge>}
                  {app.ports && <Badge tone="neutral">Port: {app.ports}</Badge>}
                </div>
                {app.url && (
                  <a
                    href={app.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 font-mono-code text-xs text-sky-700 hover:underline"
                  >
                    {app.url} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                <div className="text-[11px] font-medium text-slate-500">Host Terkait:</div>
                {app.hosts.length === 0 ? (
                  <span className="text-slate-500 dark:text-slate-400">Belum ada host ditautkan</span>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {app.hosts.map((h) => (
                      <Badge key={h.id} tone="blue">
                        {h.vm ? `VM: ${h.vm.name}` : `Host: ${h.asset?.name}`}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingAppId(null);
        }}
        title={editingAppId ? `Edit Aplikasi — ${form.code}` : "Tambah Aplikasi / Service"}
      >
        <form onSubmit={submitApp} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kode Aplikasi" required>
              <Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="APP-ERP" />
            </Field>
            <Field label="Kritikalitas">
              <Select value={form.criticality} onChange={(e) => setForm({ ...form, criticality: e.target.value })}>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </Select>
            </Field>
          </div>
          <Field label="Nama Aplikasi" required>
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sistem ERP Core" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Environment">
              <Select value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                <option value="PRODUCTION">Production</option>
                <option value="STAGING">Staging</option>
                <option value="DEVELOPMENT">Development</option>
                <option value="DR">DR</option>
              </Select>
            </Field>
            <Field label="Ports">
              <Input value={form.ports} onChange={(e) => setForm({ ...form, ports: e.target.value })} placeholder="443, 8443" />
            </Field>
          </div>
          <Field label="URL / Endpoint">
            <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://erp.corp.local" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tech Stack">
              <Input value={form.techStack} onChange={(e) => setForm({ ...form, techStack: e.target.value })} placeholder="PostgreSQL + Go + Next.js" />
            </Field>
            <Field label="Technical PIC">
              <Input value={form.technicalPic} onChange={(e) => setForm({ ...form, technicalPic: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tautkan ke VM">
              <Select value={form.primaryVmId} onChange={(e) => setForm({ ...form, primaryVmId: e.target.value })}>
                <option value="">— Opsional —</option>
                {vms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            </Field>
            <Field label="Atau Baremetal Server">
              <Select value={form.primaryAssetId} onChange={(e) => setForm({ ...form, primaryAssetId: e.target.value })}>
                <option value="">— Opsional —</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
              </Select>
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Aplikasi"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title="Hapus Aplikasi"
        message={`Hapus aplikasi "${confirmDelete?.name ?? ""}" (soft delete)?`}
        confirmLabel="Hapus Aplikasi"
        loading={deleting}
      />
    </div>
  );
}
