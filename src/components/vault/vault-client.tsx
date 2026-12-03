"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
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
  Textarea,
  useToast,
} from "@/components/ui/primitives";

export interface CredentialMetaRow {
  id: string;
  title: string;
  type: string;
  environment: string;
  username: string | null;
  targetHostUrl: string | null;
  notes: string | null;
  keyVersion: number;
  lastRotatedAt: string | null;
  nextRotationAt: string | null;
  expiresAt: string | null;
  links: Array<{
    id: string;
    asset: { id: string; assetTag: string; name: string } | null;
    vm: { id: string; name: string } | null;
    application: { id: string; code: string; name: string } | null;
  }>;
}

const TYPE_LABELS: Record<string, string> = {
  USERNAME_PASSWORD: "Username & Password",
  SSH_KEY: "SSH Private Key",
  API_TOKEN: "API Token / Key",
  SNMP: "SNMP (v2c / v3)",
  SSL_CERTIFICATE: "SSL/TLS Certificate",
  DATABASE_DSN: "Database DSN",
  OTHER: "Lainnya",
};

function isPastOrSoon(dateStr: string | null, days = 14): "expired" | "soon" | null {
  if (!dateStr) return null;
  const target = new Date(dateStr).getTime();
  const now = Date.now();
  if (target < now) return "expired";
  if (target < now + days * 24 * 60 * 60 * 1000) return "soon";
  return null;
}

const INITIAL_VAULT_FORM = {
  title: "",
  type: "USERNAME_PASSWORD",
  environment: "PRODUCTION",
  username: "",
  targetHostUrl: "",
  notes: "",
  nextRotationAt: "",
  expiresAt: "",
  linkType: "none" as "none" | "asset" | "vm" | "application",
  linkTargetId: "",
  // Secret fields by type
  password: "",
  secondaryPin: "",
  privateKey: "",
  publicKey: "",
  passphrase: "",
  token: "",
  secretKey: "",
  headerName: "Authorization",
  snmpVersion: "v2c",
  community: "",
  authProtocol: "SHA256",
  authPassword: "",
  privProtocol: "AES128",
  privPassword: "",
  certificatePem: "",
  privateKeyPem: "",
  caChainPem: "",
  connectionString: "",
  secretText: "",
};

export function VaultClient({
  credentials,
  assets,
  vms,
  applications,
  canWrite,
  canReveal,
  initialSearch = "",
}: {
  credentials: CredentialMetaRow[];
  assets: Array<{ id: string; assetTag: string; name: string }>;
  vms: Array<{ id: string; name: string }>;
  applications: Array<{ id: string; code: string; name: string }>;
  canWrite: boolean;
  canReveal: boolean;
  initialSearch?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<CredentialMetaRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reveal state (auto-hide 30 detik)
  const [revealTarget, setRevealTarget] = useState<CredentialMetaRow | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<Record<string, unknown> | null>(null);
  const [revealCountdown, setRevealCountdown] = useState(0);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState(INITIAL_VAULT_FORM);

  function resetSecretForm() {
    setForm(INITIAL_VAULT_FORM);
    setError(null);
  }

  // Countdown auto-hide 30 detik
  useEffect(() => {
    if (revealCountdown <= 0) {
      if (revealedSecret) setRevealedSecret(null);
      return;
    }
    const t = setTimeout(() => setRevealCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [revealCountdown, revealedSecret]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return credentials.filter((c) => {
      if (typeFilter && c.type !== typeFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.username?.toLowerCase().includes(q) ?? false) ||
        (c.targetHostUrl?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [credentials, search, typeFilter]);

  function buildSecretPayload(type: string): Record<string, unknown> {
    switch (type) {
      case "USERNAME_PASSWORD":
        return {
          password: form.password,
          ...(form.secondaryPin ? { secondaryPin: form.secondaryPin } : {}),
        };
      case "SSH_KEY":
        return {
          privateKey: form.privateKey,
          ...(form.publicKey ? { publicKey: form.publicKey } : {}),
          ...(form.passphrase ? { passphrase: form.passphrase } : {}),
        };
      case "API_TOKEN":
        return {
          token: form.token,
          ...(form.secretKey ? { secretKey: form.secretKey } : {}),
          ...(form.headerName ? { headerName: form.headerName } : {}),
        };
      case "SNMP":
        return {
          version: form.snmpVersion,
          ...(form.community ? { community: form.community } : {}),
          ...(form.authProtocol ? { authProtocol: form.authProtocol } : {}),
          ...(form.authPassword ? { authPassword: form.authPassword } : {}),
          ...(form.privProtocol ? { privProtocol: form.privProtocol } : {}),
          ...(form.privPassword ? { privPassword: form.privPassword } : {}),
        };
      case "SSL_CERTIFICATE":
        return {
          certificatePem: form.certificatePem,
          ...(form.privateKeyPem ? { privateKeyPem: form.privateKeyPem } : {}),
          ...(form.caChainPem ? { caChainPem: form.caChainPem } : {}),
        };
      case "DATABASE_DSN":
        return {
          connectionString: form.connectionString,
          ...(form.password ? { password: form.password } : {}),
        };
      default:
        return { secretText: form.secretText };
    }
  }

  async function handleReveal(cred: CredentialMetaRow, mode: "reveal" | "copy") {
    setRevealTarget(cred);
    setRevealError(null);
    setRevealLoading(true);
    try {
      const res = await fetch(`/api/v1/vault/${cred.id}/reveal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRevealError(json.error?.message || "Gagal membuka secret.");
        return;
      }
      setRevealedSecret(json.data.secret);
      setRevealCountdown(30);
      if (mode === "copy") {
        const firstVal = Object.values(json.data.secret)[0];
        if (typeof firstVal === "string" && navigator.clipboard) {
          await navigator.clipboard.writeText(firstVal);
          setCopiedKey("__quick__");
          setTimeout(() => setCopiedKey(null), 2000);
        }
      }
    } finally {
      setRevealLoading(false);
    }
  }

  async function copyFieldValue(key: string, value: string) {
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function closeRevealModal() {
    setRevealTarget(null);
    setRevealedSecret(null);
    setRevealCountdown(0);
    setRevealError(null);
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const links: Array<{ assetId?: string; vmId?: string; applicationId?: string }> = [];
      if (form.linkType !== "none" && form.linkTargetId) {
        if (form.linkType === "asset") links.push({ assetId: form.linkTargetId });
        if (form.linkType === "vm") links.push({ vmId: form.linkTargetId });
        if (form.linkType === "application") links.push({ applicationId: form.linkTargetId });
      }

      const res = await fetch("/api/v1/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          type: form.type,
          environment: form.environment,
          username: form.username || null,
          targetHostUrl: form.targetHostUrl || null,
          notes: form.notes || null,
          nextRotationAt: form.nextRotationAt || null,
          expiresAt: form.expiresAt || null,
          secretPayload: buildSecretPayload(form.type),
          links,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menyimpan kredensial.");
        return;
      }
      setCreateOpen(false);
      resetSecretForm();
      toast.success("Kredensial berhasil dienkripsi dan disimpan ke Vault.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitRotate(e: React.FormEvent) {
    e.preventDefault();
    if (!rotateTarget) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/vault/${rotateTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secretPayload: buildSecretPayload(rotateTarget.type),
          nextRotationAt: form.nextRotationAt || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal merotasi secret.");
        return;
      }
      setRotateTarget(null);
      resetSecretForm();
      toast.success("Secret berhasil dirotasi dengan DEK baru.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/vault/${confirmDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Gagal menghapus kredensial.");
        return;
      }
      toast.success(`Kredensial "${confirmDelete.title}" telah dihapus.`);
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  function renderSecretInputs(type: string) {
    switch (type) {
      case "USERNAME_PASSWORD":
        return (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Password" required>
              <Input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <Field label="PIN / Secondary Secret (Opsional)">
              <Input type="password" value={form.secondaryPin} onChange={(e) => setForm({ ...form, secondaryPin: e.target.value })} />
            </Field>
          </div>
        );
      case "SSH_KEY":
        return (
          <div className="space-y-3">
            <Field label="SSH Private Key (PEM / OpenSSH)" required>
              <Textarea rows={4} required className="font-mono-code text-xs" value={form.privateKey} onChange={(e) => setForm({ ...form, privateKey: e.target.value })} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
            </Field>
            <Field label="Passphrase (Opsional)">
              <Input type="password" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} />
            </Field>
          </div>
        );
      case "API_TOKEN":
        return (
          <div className="space-y-3">
            <Field label="API Token / Bearer Key" required>
              <Input type="password" required value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Secret Key (Opsional)">
                <Input type="password" value={form.secretKey} onChange={(e) => setForm({ ...form, secretKey: e.target.value })} />
              </Field>
              <Field label="Header Name">
                <Input value={form.headerName} onChange={(e) => setForm({ ...form, headerName: e.target.value })} />
              </Field>
            </div>
          </div>
        );
      case "SNMP":
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="SNMP Version">
                <Select value={form.snmpVersion} onChange={(e) => setForm({ ...form, snmpVersion: e.target.value })}>
                  <option value="v2c">SNMPv2c</option>
                  <option value="v3">SNMPv3</option>
                </Select>
              </Field>
              <Field label="Community String (v2c)">
                <Input type="password" value={form.community} onChange={(e) => setForm({ ...form, community: e.target.value })} />
              </Field>
            </div>
            {form.snmpVersion === "v3" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Auth Password (SHA256)">
                  <Input type="password" value={form.authPassword} onChange={(e) => setForm({ ...form, authPassword: e.target.value })} />
                </Field>
                <Field label="Priv Password (AES128)">
                  <Input type="password" value={form.privPassword} onChange={(e) => setForm({ ...form, privPassword: e.target.value })} />
                </Field>
              </div>
            )}
          </div>
        );
      case "SSL_CERTIFICATE":
        return (
          <div className="space-y-3">
            <Field label="Certificate PEM" required>
              <Textarea rows={3} required className="font-mono-code text-xs" value={form.certificatePem} onChange={(e) => setForm({ ...form, certificatePem: e.target.value })} />
            </Field>
            <Field label="Private Key PEM (Opsional)">
              <Textarea rows={3} className="font-mono-code text-xs" value={form.privateKeyPem} onChange={(e) => setForm({ ...form, privateKeyPem: e.target.value })} />
            </Field>
          </div>
        );
      case "DATABASE_DSN":
        return (
          <Field label="Connection String / DSN" required>
            <Input type="password" required value={form.connectionString} onChange={(e) => setForm({ ...form, connectionString: e.target.value })} placeholder="postgresql://user:pass@10.10.20.15:5432/db" />
          </Field>
        );
      default:
        return (
          <Field label="Nilai Secret" required>
            <Textarea rows={3} required value={form.secretText} onChange={(e) => setForm({ ...form, secretText: e.target.value })} />
          </Field>
        );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Lock className="h-5 w-5 text-slate-800" />
            Encrypted Credential Vault
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Envelope Encryption AES-256-GCM (KEK/DEK + AAD). Setiap aksi reveal/copy wajib tercatat di Immutable Audit Log.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!canReveal && (
            <Badge tone="amber">Mode Auditor — Metadata Saja (Reveal Diblokir)</Badge>
          )}
          {canWrite && (
            <Button
              onClick={() => {
                resetSecretForm();
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Tambah Kredensial
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-full sm:w-72">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari kredensial"
            placeholder="Cari judul, username, target host..."
          />
        </div>
        <div className="w-full sm:w-52">
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter tipe kredensial"
          >
            <option value="">Semua Tipe</option>
            {Object.entries(TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada Kredensial tersimpan"
          description="Simpan password root/admin, SSH key, API token, SNMP, atau sertifikat SSL secara terenkripsi."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Kredensial &amp; Target</th>
                <th className="px-4 py-3 font-semibold">Tipe &amp; Env</th>
                <th className="px-4 py-3 font-semibold">Username</th>
                <th className="px-4 py-3 font-semibold">Relasi CMDB</th>
                <th className="px-4 py-3 font-semibold">Rotasi / Expiry</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi Secret</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((c) => {
                const rotState = isPastOrSoon(c.nextRotationAt);
                const expState = isPastOrSoon(c.expiresAt);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                        {c.title}
                      </div>
                      <div className="font-mono-code text-[11px] text-slate-500">
                        {c.targetHostUrl || "—"} • KEK v{c.keyVersion}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div><Badge tone="neutral">{TYPE_LABELS[c.type] || c.type}</Badge></div>
                      <div><StatusBadge status={c.environment} /></div>
                    </td>
                    <td className="px-4 py-3 font-mono-code text-slate-700 dark:text-slate-300">
                      {c.username || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {c.links.length === 0 ? (
                          <span className="text-slate-500 dark:text-slate-400">—</span>
                        ) : (
                          c.links.map((l) => (
                            <Badge key={l.id} tone="blue">
                              {l.asset
                                ? `${l.asset.assetTag}`
                                : l.vm
                                  ? `VM: ${l.vm.name}`
                                  : `App: ${l.application?.code}`}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <div className="flex items-center gap-1">
                        <span>Rot: {formatDateId(c.nextRotationAt)}</span>
                        {rotState === "expired" && <Badge tone="red">Lewat</Badge>}
                        {rotState === "soon" && <Badge tone="amber">Segera</Badge>}
                      </div>
                      {c.expiresAt && (
                        <div className="mt-0.5 flex items-center gap-1 text-[11px]">
                          <span>Exp: {formatDateId(c.expiresAt)}</span>
                          {expState === "expired" && <Badge tone="red">Expired</Badge>}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canReveal ? (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleReveal(c, "reveal")}
                              title="Reveal Secret (Tercatat di Audit Log)"
                            >
                              <Eye className="h-3.5 w-3.5" /> Reveal
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleReveal(c, "copy")}
                              title="Copy Secret Pertama (Tercatat di Audit Log)"
                              aria-label={`Salin secret ${c.title}`}
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </>
                        ) : (
                          <span className="font-mono-code text-slate-500 dark:text-slate-400">••••••••</span>
                        )}
                        {canWrite && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                resetSecretForm();
                                setRotateTarget(c);
                              }}
                              title="Rotasi / Perbarui Secret"
                              aria-label={`Rotasi secret ${c.title}`}
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ id: c.id, title: c.title })}
                              className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                              title="Hapus Kredensial"
                              aria-label={`Hapus kredensial ${c.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* Modal Reveal Secret (Auto-Hide 30 detik) */}
      <Modal
        open={Boolean(revealTarget)}
        onClose={closeRevealModal}
        title={revealTarget ? `Secret Vault — ${revealTarget.title}` : "Secret Vault"}
        description="Aksi pembukaan secret ini telah dicatat secara permanen di Immutable Audit Log."
      >
        {revealLoading ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Mencatat Audit Log &amp; mendekripsi AES-256-GCM...
          </p>
        ) : revealError ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {revealError}
          </div>
        ) : revealedSecret ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span className="flex items-center gap-1.5 font-medium">
                <Clock className="h-3.5 w-3.5" />
                Auto-hide aktif: secret akan disembunyikan dalam {revealCountdown} detik
              </span>
              <Button size="sm" variant="secondary" onClick={closeRevealModal}>
                <EyeOff className="h-3.5 w-3.5" /> Sembunyikan
              </Button>
            </div>

            {copiedKey === "__quick__" && (
              <div className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">
                Secret utama telah disalin ke clipboard.
              </div>
            )}

            <div className="space-y-3">
              {Object.entries(revealedSecret).map(([k, val]) => {
                const strVal = typeof val === "string" ? val : JSON.stringify(val);
                const isMultiline = strVal.includes("\n") || strVal.length > 70;
                return (
                  <div key={k} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {k}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyFieldValue(k, strVal)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                      >
                        {copiedKey === k ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" /> Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    {isMultiline ? (
                      <pre className="max-h-48 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-3 font-mono-code text-xs text-emerald-300">
                        {strVal}
                      </pre>
                    ) : (
                      <div className="rounded-md border border-slate-200 bg-slate-950 px-3 py-2 font-mono-code text-xs text-emerald-300 break-all">
                        {strVal}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">Secret telah disembunyikan.</p>
        )}
      </Modal>

      {/* Modal Tambah Kredensial */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Simpan Kredensial Baru"
        description="Secret akan dienkripsi menggunakan DEK unik AES-256-GCM sebelum disimpan ke PostgreSQL."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Judul Kredensial" required>
              <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Root SSH Proxmox Host 01" />
            </Field>
            <Field label="Tipe Kredensial" required>
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {Object.entries(TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Environment">
              <Select value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                <option value="PRODUCTION">Production</option>
                <option value="MANAGEMENT">Management</option>
                <option value="STAGING">Staging</option>
                <option value="DEVELOPMENT">Development</option>
                <option value="DR">DR</option>
              </Select>
            </Field>
            <Field label="Username / Identifier">
              <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="root / admin" />
            </Field>
            <Field label="Host / URL Target">
              <Input value={form.targetHostUrl} onChange={(e) => setForm({ ...form, targetHostUrl: e.target.value })} placeholder="https://10.10.1.10:8006" />
            </Field>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" /> Payload Secret (Terenkripsi AES-256-GCM)
            </div>
            {renderSecretInputs(form.type)}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Tautkan ke Entitas CMDB">
              <Select
                value={form.linkType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    linkType: e.target.value as "none" | "asset" | "vm" | "application",
                    linkTargetId: "",
                  })
                }
              >
                <option value="none">— Opsional —</option>
                <option value="asset">Aset Fisik / Firewall / Switch</option>
                <option value="vm">VM Server</option>
                <option value="application">Aplikasi / Service</option>
              </Select>
            </Field>
            {form.linkType !== "none" && (
              <Field label="Target Entitas">
                <Select value={form.linkTargetId} onChange={(e) => setForm({ ...form, linkTargetId: e.target.value })}>
                  <option value="">— Pilih Target —</option>
                  {form.linkType === "asset" &&
                    assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
                  {form.linkType === "vm" &&
                    vms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  {form.linkType === "application" &&
                    applications.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                </Select>
              </Field>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Jadwal Rotasi Berikutnya">
              <Input type="date" value={form.nextRotationAt} onChange={(e) => setForm({ ...form, nextRotationAt: e.target.value })} />
            </Field>
            <Field label="Tanggal Kadaluarsa (Opsional)">
              <Input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </Field>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Mengenkripsi..." : "Simpan ke Vault"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Rotasi Secret */}
      <Modal
        open={Boolean(rotateTarget)}
        onClose={() => {
          setRotateTarget(null);
          resetSecretForm();
        }}
        title={rotateTarget ? `Rotasi Secret — ${rotateTarget.title}` : "Rotasi Secret"}
        description="Akan mengenkripsi ulang payload dengan DEK acak baru dan mencatat CREDENTIAL_ROTATE di Audit Log."
      >
        {rotateTarget && (
          <form onSubmit={submitRotate} className="space-y-3">
            {renderSecretInputs(rotateTarget.type)}
            <Field label="Jadwal Rotasi Berikutnya">
              <Input type="date" value={form.nextRotationAt} onChange={(e) => setForm({ ...form, nextRotationAt: e.target.value })} />
            </Field>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setRotateTarget(null);
                  resetSecretForm();
                }}
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving}>{saving ? "Merotasi..." : "Simpan Secret Baru"}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title="Hapus Kredensial"
        message={`Hapus kredensial "${confirmDelete?.title ?? ""}" (soft delete)? Aktivitas akan tercatat secara permanen di Audit Log.`}
        confirmLabel="Hapus Kredensial"
        loading={deleting}
      />
    </div>
  );
}
