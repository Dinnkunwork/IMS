"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  StatusBadge,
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
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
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
  });

  async function submitApp(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const hosts: Array<{ vmId?: string; assetId?: string; role?: string }> = [];
      if (form.primaryVmId) hosts.push({ vmId: form.primaryVmId, role: "Primary VM" });
      if (form.primaryAssetId) hosts.push({ assetId: form.primaryAssetId, role: "Baremetal Host" });

      const res = await fetch("/api/v1/applications", {
        method: "POST",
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
        setError(json.error?.message || "Gagal menambah aplikasi.");
        return;
      }
      setModalOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus aplikasi ini (soft delete)?")) return;
    await fetch(`/api/v1/applications/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Aplikasi &amp; Service</h1>
          <p className="text-xs text-slate-500">
            Katalog layanan/aplikasi internal beserta host VM/Server, kritikalitas, dan PIC teknis.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => { setError(null); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Tambah Aplikasi
          </Button>
        )}
      </div>

      {applications.length === 0 ? (
        <EmptyState
          title="Belum ada Aplikasi / Service"
          description="Daftarkan aplikasi perusahaan agar dapat ditautkan ke VM, Firewall Rules, Kredensial, dan Runbook."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {applications.map((app) => (
            <Card key={app.id} className="p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-code text-xs font-bold text-slate-500">{app.code}</span>
                    <h3 className="text-sm font-bold text-slate-900">{app.name}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusBadge status={app.criticality} />
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleDelete(app.id)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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

              <div className="mt-4 border-t border-slate-100 pt-2.5 text-xs">
                <div className="text-[11px] font-medium text-slate-500">Host Terkait:</div>
                {app.hosts.length === 0 ? (
                  <span className="text-slate-400">Belum ada host ditautkan</span>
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Tambah Aplikasi / Service">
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
    </div>
  );
}
