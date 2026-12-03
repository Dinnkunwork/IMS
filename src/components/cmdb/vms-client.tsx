"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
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

export interface VmRow {
  id: string;
  name: string;
  hostname: string | null;
  hypervisorVmId: string | null;
  status: string;
  environment: string;
  osName: string | null;
  osVersion: string | null;
  vcpu: number;
  ramGb: number;
  diskGb: number;
  backupPolicy: string | null;
  picName: string | null;
  hostAsset: { id: string; assetTag: string; name: string } | null;
  ipAllocations: Array<{ id: string; ipAddress: string; role: string }>;
  applicationHosts: Array<{ application: { id: string; code: string; name: string } }>;
}

export function VmsClient({
  vms,
  physicalHosts,
  canWrite,
  initialSearch = "",
}: {
  vms: VmRow[];
  physicalHosts: Array<{ id: string; assetTag: string; name: string }>;
  canWrite: boolean;
  initialSearch?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState(initialSearch);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVmId, setEditingVmId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emptyForm = () => ({
    name: "",
    hostname: "",
    hostAssetId: physicalHosts[0]?.id ?? "",
    hypervisorVmId: "",
    status: "RUNNING",
    environment: "PRODUCTION",
    osName: "Ubuntu Server",
    osVersion: "24.04 LTS",
    vcpu: "4",
    ramGb: "8",
    diskGb: "100",
    backupPolicy: "",
    picName: "",
  });

  const [form, setForm] = useState(emptyForm);

  function openCreateVm() {
    setError(null);
    setEditingVmId(null);
    setForm(emptyForm());
    setModalOpen(true);
  }

  function openEditVm(v: VmRow) {
    setError(null);
    setEditingVmId(v.id);
    setForm({
      name: v.name,
      hostname: v.hostname || "",
      hostAssetId: v.hostAsset?.id || "",
      hypervisorVmId: v.hypervisorVmId || "",
      status: v.status,
      environment: v.environment,
      osName: v.osName || "",
      osVersion: v.osVersion || "",
      vcpu: String(v.vcpu),
      ramGb: String(v.ramGb),
      diskGb: String(v.diskGb),
      backupPolicy: v.backupPolicy || "",
      picName: v.picName || "",
    });
    setModalOpen(true);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vms;
    return vms.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        (v.hostname?.toLowerCase().includes(q) ?? false) ||
        (v.osName?.toLowerCase().includes(q) ?? false) ||
        (v.hostAsset?.name.toLowerCase().includes(q) ?? false)
    );
  }, [vms, search]);

  async function submitVm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingVmId);
      const res = await fetch(isEdit ? `/api/v1/vms/${editingVmId}` : "/api/v1/vms", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          hostAssetId: form.hostAssetId || null,
          vcpu: Number(form.vcpu),
          ramGb: Number(form.ramGb),
          diskGb: Number(form.diskGb),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui VM." : "Gagal menambah VM."));
        return;
      }
      setModalOpen(false);
      setEditingVmId(null);
      setForm(emptyForm());
      toast.success(isEdit ? `VM "${form.name}" berhasil diperbarui.` : `VM "${form.name}" berhasil ditambahkan.`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/vms/${confirmDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Gagal menghapus VM.");
        return;
      }
      toast.success(`VM "${confirmDelete.name}" berhasil dihapus.`);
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
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">VM Server</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventaris virtual machine, alokasi vCPU/RAM/Disk, relasi Physical Host, IP, dan Aplikasi.
          </p>
        </div>
        {canWrite && (
          <Button onClick={openCreateVm}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Tambah VM
          </Button>
        )}
      </div>

      <div className="w-full sm:w-80">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Cari VM Server"
          placeholder="Cari nama VM, hostname, OS, host..."
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada VM Server"
          description="Tambahkan VM dan tautkan ke Physical Server host serta alokasi IP dari modul IPAM."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">VM / Hostname</th>
                <th className="px-4 py-3 font-semibold">Physical Host</th>
                <th className="px-4 py-3 font-semibold">OS &amp; Resource</th>
                <th className="px-4 py-3 font-semibold">IP Addresses</th>
                <th className="px-4 py-3 font-semibold">Aplikasi</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {canWrite && <th className="px-4 py-3 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{v.name}</div>
                    <div className="font-mono-code text-[11px] text-slate-500">
                      {v.hostname || "—"} {v.hypervisorVmId ? `(#${v.hypervisorVmId})` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                    {v.hostAsset ? (
                      <div>
                        <div className="font-medium">{v.hostAsset.name}</div>
                        <div className="font-mono-code text-[11px] text-slate-500">{v.hostAsset.assetTag}</div>
                      </div>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">Belum ditautkan</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-mono-code font-medium text-slate-800 dark:text-slate-200">
                      {v.vcpu} vCPU • {v.ramGb} GB RAM • {v.diskGb} GB
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {[v.osName, v.osVersion].filter(Boolean).join(" ") || "—"}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {v.ipAllocations.length === 0 ? (
                      <span className="text-slate-500 dark:text-slate-400">—</span>
                    ) : (
                      v.ipAllocations.map((ip) => (
                        <div key={ip.id} className="font-mono-code text-[11px] text-slate-800 dark:text-slate-200">
                          {ip.ipAddress}
                        </div>
                      ))
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {v.applicationHosts.length === 0 ? (
                        <span className="text-slate-500 dark:text-slate-400">—</span>
                      ) : (
                        v.applicationHosts.map((ah) => (
                          <Badge key={ah.application.id} tone="purple">{ah.application.code}</Badge>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    <div><StatusBadge status={v.status} /></div>
                    <div><StatusBadge status={v.environment} /></div>
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditVm(v)}
                          className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                          title="Edit VM"
                          aria-label={`Edit VM ${v.name}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ id: v.id, name: v.name })}
                          className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                          title="Hapus VM"
                          aria-label={`Hapus VM ${v.name}`}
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

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingVmId(null);
        }}
        title={editingVmId ? `Edit VM — ${form.name}` : "Tambah VM Server"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitVm} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nama VM" required>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="vm-erp-app-01" />
            </Field>
            <Field label="Hostname / FQDN">
              <Input value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} placeholder="erp-app-01.corp.local" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Physical Server Host">
              <Select value={form.hostAssetId} onChange={(e) => setForm({ ...form, hostAssetId: e.target.value })}>
                <option value="">— Tanpa Host —</option>
                {physicalHosts.map((h) => (
                  <option key={h.id} value={h.id}>{h.assetTag} — {h.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Hypervisor VM ID">
              <Input value={form.hypervisorVmId} onChange={(e) => setForm({ ...form, hypervisorVmId: e.target.value })} placeholder="101" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="vCPU" required>
              <Input type="number" min={1} required value={form.vcpu} onChange={(e) => setForm({ ...form, vcpu: e.target.value })} />
            </Field>
            <Field label="RAM (GB)" required>
              <Input type="number" min={1} required value={form.ramGb} onChange={(e) => setForm({ ...form, ramGb: e.target.value })} />
            </Field>
            <Field label="Disk (GB)" required>
              <Input type="number" min={1} required value={form.diskGb} onChange={(e) => setForm({ ...form, diskGb: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="OS Name">
              <Input value={form.osName} onChange={(e) => setForm({ ...form, osName: e.target.value })} />
            </Field>
            <Field label="OS Version">
              <Input value={form.osVersion} onChange={(e) => setForm({ ...form, osVersion: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="RUNNING">Running</option>
                <option value="STOPPED">Stopped</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="DECOMMISSIONED">Decommissioned</option>
              </Select>
            </Field>
            <Field label="Environment">
              <Select value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                <option value="PRODUCTION">Production</option>
                <option value="STAGING">Staging</option>
                <option value="DEVELOPMENT">Development</option>
                <option value="DR">DR</option>
                <option value="MANAGEMENT">Management</option>
              </Select>
            </Field>
          </div>
          <Field label="Kebijakan Backup">
            <Input value={form.backupPolicy} onChange={(e) => setForm({ ...form, backupPolicy: e.target.value })} placeholder="Daily PBS 02:00, retensi 14 hari" />
          </Field>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan VM"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title="Hapus VM Server"
        message={`Hapus VM "${confirmDelete?.name ?? ""}" (soft delete)?`}
        confirmLabel="Hapus VM"
        loading={deleting}
      />
    </div>
  );
}
