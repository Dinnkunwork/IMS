"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileCode2,
  Network,
  Pencil,
  Plus,
  Shield,
  Trash2,
  Upload,
} from "lucide-react";
import { formatDateId, formatDateTimeId } from "@/lib/utils";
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

export interface FirewallListRow {
  id: string;
  vendor: string;
  haMode: string;
  managementUrl: string | null;
  lastConfigSyncAt: string | null;
  asset: {
    id: string;
    assetTag: string;
    name: string;
    hostname: string | null;
    model: string | null;
    firmwareVersion: string | null;
    status: string;
    environment: string;
    site: { id: string; code: string; name: string } | null;
  };
  _count: {
    interfaces: number;
    rules: number;
    vpnTunnels: number;
    configBackups: number;
  };
}

interface FirewallDetailData {
  id: string;
  vendor: string;
  haMode: string;
  managementUrl: string | null;
  lastConfigSyncAt: string | null;
  asset: {
    id: string;
    assetTag: string;
    name: string;
    hostname: string | null;
    model: string | null;
    firmwareVersion: string | null;
    status: string;
    environment: string;
    site: { code: string; name: string } | null;
  };
  interfaces: Array<{
    id: string;
    name: string;
    zone: string | null;
    ipCidr: string | null;
    vlanNumber: number | null;
    role: string | null;
    status: string;
    description: string | null;
  }>;
  rules: Array<{
    id: string;
    externalRuleId: string | null;
    sequence: number;
    name: string;
    chainOrType: string;
    sourceZone: string | null;
    sourceAddress: string;
    destZone: string | null;
    destAddress: string;
    servicePort: string;
    action: string;
    natEnabled: boolean;
    natDetail: string | null;
    isEnabled: boolean;
    isLogged: boolean;
    ticketNumber: string | null;
    businessReason: string | null;
    reviewDueDate: string | null;
    appLinks: Array<{ application: { id: string; code: string; name: string } }>;
  }>;
  vpnTunnels: Array<{
    id: string;
    name: string;
    vpnType: string;
    localGateway: string | null;
    remoteGateway: string | null;
    localSubnets: string | null;
    remoteSubnets: string | null;
    encryptionInfo: string | null;
    status: string;
    remotePic: string | null;
  }>;
  configBackups: Array<{
    id: string;
    fileName: string;
    fileSizeBytes: number;
    sha256Checksum: string;
    vendorFormat: string;
    importedRules: number;
    notes: string | null;
    createdAt: string;
    uploadedBy: { name: string; email: string };
  }>;
}

interface ImportPreviewResponse {
  vendor: string;
  detectedVersion?: string;
  hostname?: string;
  warnings: Array<{ message: string }>;
  summary: {
    added: number;
    modified: number;
    unchanged: number;
    removed: number;
    interfacesCount: number;
    vpnTunnelsCount: number;
  };
  ruleDiffs: Array<{
    status: "ADDED" | "MODIFIED" | "UNCHANGED" | "REMOVED";
    externalRuleId: string;
    name: string;
    changedFields?: string[];
    incoming?: {
      sourceAddress: string;
      destAddress: string;
      servicePort: string;
      action: string;
      natEnabled: boolean;
      ticketNumber?: string | null;
    };
  }>;
}

const VENDOR_LABELS: Record<string, string> = {
  FORTIGATE: "FortiGate (FortiOS)",
  MIKROTIK: "MikroTik (RouterOS)",
  WATCHGUARD_FIREBOX: "WatchGuard Firebox",
  OTHER: "Lainnya",
};

function isRiskyRule(r: { action: string; sourceAddress: string; destAddress: string; isEnabled: boolean }): boolean {
  if (!r.isEnabled || r.action !== "ALLOW") return false;
  const isAny = (v: string) => /^(any|all|0\.0\.0\.0\/0)$/i.test(v.trim());
  return isAny(r.sourceAddress) && isAny(r.destAddress);
}

export function FirewallsClient({
  firewalls,
  sites,
  applications,
  canWrite,
  canDownloadBackup,
}: {
  firewalls: FirewallListRow[];
  sites: Array<{ id: string; code: string; name: string }>;
  applications: Array<{ id: string; code: string; name: string }>;
  canWrite: boolean;
  canDownloadBackup: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string>(firewalls[0]?.id ?? "");
  const [detail, setDetail] = useState<FirewallDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"rules" | "interfaces" | "vpns" | "import" | "backups">("rules");
  const [ruleSearch, setRuleSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "rule" | "vpn";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Modals
  const [fwModalOpen, setFwModalOpen] = useState(false);
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [vpnModalOpen, setVpnModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Import Wizard State
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importVendor, setImportVendor] = useState("");
  const [removeMissing, setRemoveMissing] = useState(false);
  const [importNotes, setImportNotes] = useState("");
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const [fwForm, setFwForm] = useState({
    assetTag: "",
    name: "",
    hostname: "",
    vendor: "FORTIGATE",
    haMode: "ACTIVE_PASSIVE",
    model: "",
    firmwareVersion: "",
    siteId: "",
    environment: "PRODUCTION",
    managementUrl: "",
  });

  const emptyRuleForm = () => ({
    name: "",
    chainOrType: "POLICY",
    sourceZone: "LAN",
    sourceAddress: "",
    destZone: "WAN",
    destAddress: "",
    servicePort: "TCP/443",
    action: "ALLOW",
    natEnabled: false,
    natDetail: "",
    ticketNumber: "",
    businessReason: "",
    reviewDueDate: "",
    applicationId: "",
  });

  const [ruleForm, setRuleForm] = useState(emptyRuleForm);

  function openCreateRule() {
    setError(null);
    setEditingRuleId(null);
    setRuleForm(emptyRuleForm());
    setRuleModalOpen(true);
  }

  function openEditRule(r: FirewallDetailData["rules"][number]) {
    setError(null);
    setEditingRuleId(r.id);
    setRuleForm({
      name: r.name,
      chainOrType: r.chainOrType,
      sourceZone: r.sourceZone || "",
      sourceAddress: r.sourceAddress,
      destZone: r.destZone || "",
      destAddress: r.destAddress,
      servicePort: r.servicePort,
      action: r.action,
      natEnabled: r.natEnabled,
      natDetail: r.natDetail || "",
      ticketNumber: r.ticketNumber || "",
      businessReason: r.businessReason || "",
      reviewDueDate: r.reviewDueDate ? r.reviewDueDate.slice(0, 10) : "",
      applicationId: r.appLinks[0]?.application.id || "",
    });
    setRuleModalOpen(true);
  }

  const [vpnForm, setVpnForm] = useState({
    name: "",
    vpnType: "IPSEC_S2S",
    localGateway: "",
    remoteGateway: "",
    localSubnets: "",
    remoteSubnets: "",
    encryptionInfo: "IKEv2 AES256-SHA256 DH14",
    remotePic: "",
  });

  async function fetchDetail(id: string, signal?: AbortSignal) {
    if (!id) {
      setDetail(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/firewalls/${id}`, { signal });
      if (res.ok) {
        const json = await res.json();
        setDetail(json.data);
        setImportVendor(json.data.vendor);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        toast.error("Gagal memuat data firewall.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!selectedId) return;
    setPreviewData(null);
    setImportFile(null);
    setImportMsg(null);
    const controller = new AbortController();
    fetchDetail(selectedId, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const filteredRules = useMemo(() => {
    if (!detail) return [];
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return detail.rules;
    return detail.rules.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.sourceAddress.toLowerCase().includes(q) ||
        r.destAddress.toLowerCase().includes(q) ||
        r.servicePort.toLowerCase().includes(q) ||
        (r.ticketNumber?.toLowerCase().includes(q) ?? false)
    );
  }, [detail, ruleSearch]);

  async function submitFirewall(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/firewalls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fwForm,
          siteId: fwForm.siteId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah firewall.");
        return;
      }
      setFwModalOpen(false);
      setSelectedId(json.data.id);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitRule(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      const isEdit = Boolean(editingRuleId);
      const res = await fetch(
        isEdit
          ? `/api/v1/firewalls/${detail.id}/rules/${editingRuleId}`
          : `/api/v1/firewalls/${detail.id}/rules`,
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...ruleForm,
            reviewDueDate: ruleForm.reviewDueDate || null,
            applicationIds: ruleForm.applicationId ? [ruleForm.applicationId] : [],
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || (isEdit ? "Gagal memperbarui rule." : "Gagal menambah rule."));
        return;
      }
      setRuleModalOpen(false);
      setEditingRuleId(null);
      setRuleForm(emptyRuleForm());
      toast.success(isEdit ? `Rule "${ruleForm.name}" diperbarui.` : `Rule "${ruleForm.name}" ditambahkan.`);
      await fetchDetail(detail.id);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete() {
    if (!detail || !confirmDelete) return;
    setDeleting(true);
    try {
      const url =
        confirmDelete.type === "rule"
          ? `/api/v1/firewalls/${detail.id}/rules/${confirmDelete.id}`
          : `/api/v1/firewalls/${detail.id}/vpns/${confirmDelete.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        toast.error(
          `Gagal menghapus ${confirmDelete.type === "rule" ? "firewall rule" : "VPN tunnel"}.`
        );
        return;
      }
      toast.success(
        `${confirmDelete.type === "rule" ? "Rule" : "VPN tunnel"} "${confirmDelete.label}" dihapus.`
      );
      setConfirmDelete(null);
      await fetchDetail(detail.id);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function submitVpn(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/firewalls/${detail.id}/vpns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vpnForm),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah VPN tunnel.");
        return;
      }
      setVpnModalOpen(false);
      await fetchDetail(detail.id);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function runDryRunPreview() {
    if (!detail || !importFile) return;
    setPreviewLoading(true);
    setImportMsg(null);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      if (importVendor) fd.append("vendor", importVendor);

      const res = await fetch(`/api/v1/firewalls/${detail.id}/import/preview`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal mem-parse file konfigurasi.");
        return;
      }
      setPreviewData(json.data);
    } finally {
      setPreviewLoading(false);
    }
  }

  async function commitImport() {
    if (!detail || !importFile) return;
    setCommitLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      if (importVendor) fd.append("vendor", importVendor);
      fd.append("removeMissing", String(removeMissing));
      if (importNotes) fd.append("notes", importNotes);

      const res = await fetch(`/api/v1/firewalls/${detail.id}/import/commit`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal commit import config.");
        return;
      }
      const s = json.data.stats;
      setImportMsg(
        `Import sukses & diarsipkan ke MinIO: ${s.createdRules} rule baru, ${s.updatedRules} diperbarui, ${s.removedRules} dihapus, ${s.interfaces} interface, ${s.vpns} VPN.`
      );
      setPreviewData(null);
      setImportFile(null);
      await fetchDetail(detail.id);
      router.refresh();
    } finally {
      setCommitLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Shield className="h-5 w-5 text-slate-800" />
            Firewall Management &amp; Config Parser
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventaris unit HA, Interface/Zone, Policy/Rules, VPN Tunnels, arsip MinIO, dan parser otomatis FortiGate / MikroTik / WatchGuard Firebox.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => { setError(null); setFwModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Tambah Unit Firewall
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Firewall List */}
        <div className="lg:col-span-3 space-y-2.5">
          {firewalls.length === 0 ? (
            <EmptyState
              title="Belum ada Unit Firewall"
              description="Daftarkan unit FortiGate, MikroTik, atau WatchGuard Firebox untuk mulai mendokumentasikan rules & backup config."
            />
          ) : (
            firewalls.map((fw) => {
              const active = fw.id === selectedId;
              return (
                <button
                  key={fw.id}
                  type="button"
                  onClick={() => setSelectedId(fw.id)}
                  className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-code text-xs font-bold">{fw.asset.assetTag}</span>
                    <Badge tone={active ? "blue" : "neutral"}>{fw.vendor.replace("_", " ")}</Badge>
                  </div>
                  <div className="mt-1 text-sm font-semibold">{fw.asset.name}</div>
                  <div className={`mt-1 text-[11px] ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                    {fw._count.rules} rules • {fw._count.interfaces} ifaces • {fw._count.vpnTunnels} VPN
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Tabs */}
        <div className="lg:col-span-9 space-y-4">
          {loading ? (
            <Card className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Memuat data firewall...</Card>
          ) : !detail ? (
            <EmptyState
              title="Pilih Unit Firewall"
              description="Pilih unit firewall di panel kiri untuk melihat rules, interface, VPN, atau menjalankan Import Config Wizard."
            />
          ) : (
            <>
              {/* Header Info */}
              <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{detail.asset.name}</h2>
                    <Badge tone="blue">{VENDOR_LABELS[detail.vendor] || detail.vendor}</Badge>
                    <Badge tone="neutral">{detail.haMode.replace("_", " ")}</Badge>
                    <StatusBadge status={detail.asset.environment} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Tag: <span className="font-mono-code">{detail.asset.assetTag}</span>
                    {detail.asset.model ? ` • ${detail.asset.model}` : ""}
                    {detail.asset.firmwareVersion ? ` • FW: ${detail.asset.firmwareVersion}` : ""}
                    {detail.lastConfigSyncAt ? ` • Last Sync: ${formatDateTimeId(detail.lastConfigSyncAt)}` : ""}
                  </p>
                </div>
                {canWrite && (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setActiveTab("import")}>
                      <Upload className="h-3.5 w-3.5" /> Import Config
                    </Button>
                    <Button size="sm" onClick={openCreateRule}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Tambah Rule
                    </Button>
                  </div>
                )}
              </Card>

              {/* Sub-Tabs */}
              <Tabs
                ariaLabel="Tab detail firewall"
                value={activeTab}
                onChange={setActiveTab}
                items={[
                  { value: "rules", label: "Policy / Rules", count: detail.rules.length },
                  { value: "interfaces", label: "Interfaces", count: detail.interfaces.length },
                  { value: "vpns", label: "VPN Tunnels", count: detail.vpnTunnels.length },
                  { value: "import", label: "Import Config Parser" },
                  { value: "backups", label: "Arsip Backup", count: detail.configBackups.length },
                ]}
              />

              {/* TAB: RULES */}
              {activeTab === "rules" && (
                <div className="space-y-3">
                  <div className="w-full sm:w-80">
                    <Input
                      value={ruleSearch}
                      onChange={(e) => setRuleSearch(e.target.value)}
                      aria-label="Cari firewall rule"
                      placeholder="Cari nama rule, source/dest IP, port, ticket..."
                    />
                  </div>
                  <Card className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold"># / Nama Rule</th>
                          <th className="px-3 py-2.5 font-semibold">Source → Destination</th>
                          <th className="px-3 py-2.5 font-semibold">Service / Port</th>
                          <th className="px-3 py-2.5 font-semibold">Action &amp; NAT</th>
                          <th className="px-3 py-2.5 font-semibold">Ticket / Review</th>
                          {canWrite && <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredRules.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                              Belum ada rule. Tambah manual atau gunakan tab &ldquo;Import Config Parser&rdquo;.
                            </td>
                          </tr>
                        ) : (
                          filteredRules.map((r) => {
                            const risky = isRiskyRule(r);
                            return (
                              <tr key={r.id} className={risky ? "bg-red-50/50 dark:bg-red-950/20" : "hover:bg-slate-50/60 dark:hover:bg-slate-800/50"}>
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono-code text-[11px] text-slate-500 dark:text-slate-400">
                                      {r.externalRuleId || r.sequence}
                                    </span>
                                    <span className={`font-semibold ${r.isEnabled ? "text-slate-900 dark:text-slate-100" : "text-slate-500 line-through dark:text-slate-400"}`}>
                                      {r.name}
                                    </span>
                                    {risky && (
                                      <span title="Risiko Audit: ANY -> ANY ALLOW">
                                        <AlertTriangle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    {r.chainOrType} {!r.isEnabled && "• DISABLED"}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 font-mono-code text-[11px]">
                                  <div>
                                    {r.sourceZone && <span className="text-slate-500 dark:text-slate-400">[{r.sourceZone}] </span>}
                                    {r.sourceAddress}
                                  </div>
                                  <div className="text-slate-600 dark:text-slate-300">
                                    → {r.destZone && <span className="text-slate-500 dark:text-slate-400">[{r.destZone}] </span>}
                                    {r.destAddress}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 font-mono-code text-[11px] text-slate-800 dark:text-slate-200">
                                  {r.servicePort}
                                </td>
                                <td className="px-3 py-2.5 space-y-1">
                                  <div>
                                    <Badge tone={r.action === "ALLOW" ? "green" : "red"}>
                                      {r.action}
                                    </Badge>
                                  </div>
                                  {r.natEnabled && (
                                    <div className="text-[10px] text-sky-700 dark:text-sky-400 font-medium">
                                      NAT: {r.natDetail || "Enabled"}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                                  {r.ticketNumber ? (
                                    <Badge tone="purple">{r.ticketNumber}</Badge>
                                  ) : (
                                    <span className="text-slate-500 dark:text-slate-400">Tanpa ticket</span>
                                  )}
                                  {r.reviewDueDate && (
                                    <div className="mt-0.5 text-[10px]">
                                      Rev: {formatDateId(r.reviewDueDate)}
                                    </div>
                                  )}
                                </td>
                                {canWrite && (
                                  <td className="px-3 py-2.5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openEditRule(r)}
                                        className={`rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${FOCUS_RING_CLASS}`}
                                        title="Edit Rule"
                                        aria-label={`Edit firewall rule ${r.name}`}
                                      >
                                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDelete({ type: "rule", id: r.id, label: r.name })
                                        }
                                        className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                                        title="Hapus Rule"
                                        aria-label={`Hapus firewall rule ${r.name}`}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </Card>
                </div>
              )}

              {/* TAB: INTERFACES */}
              {activeTab === "interfaces" && (
                <Card className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Interface</th>
                        <th className="px-4 py-2.5 font-semibold">Zone / Role</th>
                        <th className="px-4 py-2.5 font-semibold">IP / CIDR</th>
                        <th className="px-4 py-2.5 font-semibold">VLAN</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                        <th className="px-4 py-2.5 font-semibold">Deskripsi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.interfaces.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            Belum ada interface tercatat. Import file config untuk mengekstrak otomatis.
                          </td>
                        </tr>
                      ) : (
                        detail.interfaces.map((iface) => (
                          <tr key={iface.id}>
                            <td className="px-4 py-2.5 font-mono-code font-semibold text-slate-900 dark:text-slate-100">
                              <Network className="mr-1.5 inline h-3.5 w-3.5 text-slate-400" />
                              {iface.name}
                            </td>
                            <td className="px-4 py-2.5">{iface.zone || iface.role || "—"}</td>
                            <td className="px-4 py-2.5 font-mono-code">{iface.ipCidr || "—"}</td>
                            <td className="px-4 py-2.5 font-mono-code">{iface.vlanNumber ?? "—"}</td>
                            <td className="px-4 py-2.5">
                              <Badge tone={iface.status === "UP" ? "green" : "red"}>{iface.status}</Badge>
                            </td>
                            <td className="px-4 py-2.5 text-slate-500">{iface.description || "—"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </Card>
              )}

              {/* TAB: VPNS */}
              {activeTab === "vpns" && (
                <div className="space-y-3">
                  {canWrite && (
                    <div className="flex justify-end">
                      <Button size="sm" onClick={() => { setError(null); setVpnModalOpen(true); }}>
                        <Plus className="h-3.5 w-3.5" /> Tambah VPN Tunnel
                      </Button>
                    </div>
                  )}
                  <Card className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Nama Tunnel</th>
                          <th className="px-4 py-2.5 font-semibold">Tipe</th>
                          <th className="px-4 py-2.5 font-semibold">Local → Remote GW</th>
                          <th className="px-4 py-2.5 font-semibold">Subnets</th>
                          <th className="px-4 py-2.5 font-semibold">Enkripsi</th>
                          {canWrite && <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {detail.vpnTunnels.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                              Belum ada VPN Tunnel tercatat.
                            </td>
                          </tr>
                        ) : (
                          detail.vpnTunnels.map((v) => (
                            <tr key={v.id}>
                              <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">{v.name}</td>
                              <td className="px-4 py-2.5"><Badge tone="blue">{v.vpnType}</Badge></td>
                              <td className="px-4 py-2.5 font-mono-code text-[11px]">
                                {v.localGateway || "—"} → {v.remoteGateway || "—"}
                              </td>
                              <td className="px-4 py-2.5 font-mono-code text-[11px]">
                                {v.localSubnets || "—"} ↔ {v.remoteSubnets || "—"}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{v.encryptionInfo || "—"}</td>
                              {canWrite && (
                                <td className="px-4 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDelete({ type: "vpn", id: v.id, label: v.name })
                                    }
                                    className={`rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                                    title="Hapus VPN Tunnel"
                                    aria-label={`Hapus VPN tunnel ${v.name}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </Card>
                </div>
              )}

              {/* TAB: IMPORT CONFIG WIZARD */}
              {activeTab === "import" && (
                <Card className="p-5 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <FileCode2 className="h-5 w-5 text-slate-700 dark:text-slate-300 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Import &amp; Dry-Run Diff Config Parser
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Mendukung FortiGate (<code>.conf</code>), MikroTik (<code>.rsc</code>), dan WatchGuard Firebox (<code>.xml</code>). Secret/PSK vendor otomatis diabaikan; catatan ticket &amp; alasan bisnis yang sudah ada di IMS tetap dipertahankan saat merge.
                      </p>
                    </div>
                  </div>

                  {!canWrite ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Hanya Super Admin / Infra Engineer yang dapat melakukan import konfigurasi.</p>
                  ) : (
                    <>
                      <div className="grid gap-3 md:grid-cols-3">
                        <Field label="File Konfigurasi (.conf / .rsc / .xml)" required>
                          <Input
                            type="file"
                            accept=".conf,.rsc,.xml,.txt"
                            onChange={(e) => {
                              setImportFile(e.target.files?.[0] || null);
                              setPreviewData(null);
                              setImportMsg(null);
                            }}
                            className="pt-1.5"
                          />
                        </Field>
                        <Field label="Format Vendor">
                          <Select value={importVendor} onChange={(e) => setImportVendor(e.target.value)}>
                            <option value="FORTIGATE">FortiGate (FortiOS .conf)</option>
                            <option value="MIKROTIK">MikroTik (RouterOS .rsc)</option>
                            <option value="WATCHGUARD_FIREBOX">WatchGuard Firebox (.xml)</option>
                          </Select>
                        </Field>
                        <Field label="Catatan Arsip Backup (Opsional)">
                          <Input
                            value={importNotes}
                            onChange={(e) => setImportNotes(e.target.value)}
                            placeholder="Backup pasca CR-2026-041"
                          />
                        </Field>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={removeMissing}
                            onChange={(e) => setRemoveMissing(e.target.checked)}
                          />
                          Hapus rule lama yang tidak ditemukan di file config baru
                        </label>
                        <Button
                          variant="secondary"
                          disabled={!importFile || previewLoading}
                          onClick={runDryRunPreview}
                        >
                          {previewLoading ? "Mem-parse..." : "1. Jalankan Dry-Run Preview"}
                        </Button>
                      </div>

                      {error && (
                        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                          {error}
                        </div>
                      )}

                      {importMsg && (
                        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          {importMsg}
                        </div>
                      )}

                      {previewData && (
                        <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs">
                              <strong>Terdeteksi:</strong> {previewData.vendor}
                              {previewData.detectedVersion ? ` (${previewData.detectedVersion})` : ""}
                              {previewData.hostname ? ` • Hostname: ${previewData.hostname}` : ""}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <Badge tone="green">+{previewData.summary.added} Baru</Badge>
                              <Badge tone="amber">~{previewData.summary.modified} Berubah</Badge>
                              <Badge tone="neutral">={previewData.summary.unchanged} Sama</Badge>
                              <Badge tone="red">-{previewData.summary.removed} Hilang</Badge>
                              <Badge tone="blue">{previewData.summary.interfacesCount} Ifaces</Badge>
                              <Badge tone="purple">{previewData.summary.vpnTunnelsCount} VPN</Badge>
                            </div>
                          </div>

                          {previewData.warnings.length > 0 && (
                            <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                              {previewData.warnings.map((w, i) => (
                                <div key={i}>⚠ {w.message}</div>
                              ))}
                            </div>
                          )}

                          <div className="max-h-64 overflow-auto rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-slate-100 text-slate-600 dark:text-slate-400 sticky top-0">
                                <tr>
                                  <th className="px-3 py-1.5">Diff</th>
                                  <th className="px-3 py-1.5">ID / Nama</th>
                                  <th className="px-3 py-1.5">Detail</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {previewData.ruleDiffs.slice(0, 100).map((d, i) => (
                                  <tr key={`${d.externalRuleId}-${i}`}>
                                    <td className="px-3 py-1.5">
                                      <Badge
                                        tone={
                                          d.status === "ADDED"
                                            ? "green"
                                            : d.status === "MODIFIED"
                                              ? "amber"
                                              : d.status === "REMOVED"
                                                ? "red"
                                                : "neutral"
                                        }
                                      >
                                        {d.status}
                                      </Badge>
                                    </td>
                                    <td className="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                                      <span className="font-mono-code text-slate-500 dark:text-slate-400 mr-1.5">
                                        {d.externalRuleId}
                                      </span>
                                      {d.name}
                                    </td>
                                    <td className="px-3 py-1.5 font-mono-code text-slate-600 dark:text-slate-400">
                                      {d.changedFields?.length
                                        ? `Berubah: ${d.changedFields.join(", ")}`
                                        : d.incoming
                                          ? `${d.incoming.sourceAddress} → ${d.incoming.destAddress} (${d.incoming.servicePort}) [${d.incoming.action}]`
                                          : "Tidak ditemukan di config baru"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="flex justify-end">
                            <Button disabled={commitLoading} onClick={commitImport}>
                              {commitLoading
                                ? "Mengarsipkan ke MinIO & Menyimpan..."
                                : "2. Konfirmasi & Commit Import"}
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </Card>
              )}

              {/* TAB: BACKUPS */}
              {activeTab === "backups" && (
                <Card className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">File Config</th>
                        <th className="px-4 py-2.5 font-semibold">SHA-256 Checksum</th>
                        <th className="px-4 py-2.5 font-semibold">Rules</th>
                        <th className="px-4 py-2.5 font-semibold">Uploader &amp; Waktu</th>
                        {canDownloadBackup && <th className="px-4 py-2.5 text-right font-semibold">Download</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.configBackups.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            Belum ada arsip backup konfigurasi di MinIO.
                          </td>
                        </tr>
                      ) : (
                        detail.configBackups.map((b) => (
                          <tr key={b.id}>
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                <Archive className="h-3.5 w-3.5 text-slate-400" />
                                {b.fileName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {(b.fileSizeBytes / 1024).toFixed(1)} KB • {b.vendorFormat}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 font-mono-code text-[10px] text-slate-500">
                              {b.sha256Checksum.slice(0, 16)}…
                            </td>
                            <td className="px-4 py-2.5 font-mono-code">{b.importedRules}</td>
                            <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                              <div>{b.uploadedBy.name}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">{formatDateTimeId(b.createdAt)}</div>
                            </td>
                            {canDownloadBackup && (
                              <td className="px-4 py-2.5 text-right">
                                <a
                                  href={`/api/v1/firewalls/backups/${b.id}`}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Download className="h-3.5 w-3.5" /> Unduh
                                </a>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal Tambah Firewall */}
      <Modal open={fwModalOpen} onClose={() => setFwModalOpen(false)} title="Tambah Unit Firewall">
        <form onSubmit={submitFirewall} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Asset Tag" required>
              <Input required value={fwForm.assetTag} onChange={(e) => setFwForm({ ...fwForm, assetTag: e.target.value })} placeholder="AST-FW-001" />
            </Field>
            <Field label="Vendor" required>
              <Select value={fwForm.vendor} onChange={(e) => setFwForm({ ...fwForm, vendor: e.target.value })}>
                <option value="FORTIGATE">FortiGate (FortiOS)</option>
                <option value="MIKROTIK">MikroTik (RouterOS)</option>
                <option value="WATCHGUARD_FIREBOX">WatchGuard Firebox</option>
                <option value="OTHER">Lainnya</option>
              </Select>
            </Field>
          </div>
          <Field label="Nama Unit Firewall" required>
            <Input required value={fwForm.name} onChange={(e) => setFwForm({ ...fwForm, name: e.target.value })} placeholder="FG-200F-DC-Primary" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Model">
              <Input value={fwForm.model} onChange={(e) => setFwForm({ ...fwForm, model: e.target.value })} placeholder="FortiGate 200F / CCR2116 / M390" />
            </Field>
            <Field label="Mode HA">
              <Select value={fwForm.haMode} onChange={(e) => setFwForm({ ...fwForm, haMode: e.target.value })}>
                <option value="STANDALONE">Standalone</option>
                <option value="ACTIVE_PASSIVE">Active-Passive HA</option>
                <option value="ACTIVE_ACTIVE">Active-Active HA</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Site">
              <Select value={fwForm.siteId} onChange={(e) => setFwForm({ ...fwForm, siteId: e.target.value })}>
                <option value="">— Opsional —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </Select>
            </Field>
            <Field label="Firmware Version">
              <Input value={fwForm.firmwareVersion} onChange={(e) => setFwForm({ ...fwForm, firmwareVersion: e.target.value })} placeholder="7.4.5" />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFwModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Firewall"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah / Edit Rule Manual */}
      <Modal
        open={ruleModalOpen}
        onClose={() => {
          setRuleModalOpen(false);
          setEditingRuleId(null);
        }}
        title={editingRuleId ? `Edit Firewall Rule — ${ruleForm.name}` : "Tambah Firewall Rule Manual"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitRule} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nama Rule" required>
              <Input required value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} placeholder="Allow HTTPS to ERP" />
            </Field>
            <Field label="Action">
              <Select value={ruleForm.action} onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value })}>
                <option value="ALLOW">ALLOW</option>
                <option value="DENY">DENY</option>
                <option value="DROP">DROP</option>
                <option value="REJECT">REJECT</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Source Zone">
              <Input value={ruleForm.sourceZone} onChange={(e) => setRuleForm({ ...ruleForm, sourceZone: e.target.value })} />
            </Field>
            <Field label="Source Address" required>
              <Input required value={ruleForm.sourceAddress} onChange={(e) => setRuleForm({ ...ruleForm, sourceAddress: e.target.value })} placeholder="10.10.20.0/24" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dest Zone">
              <Input value={ruleForm.destZone} onChange={(e) => setRuleForm({ ...ruleForm, destZone: e.target.value })} />
            </Field>
            <Field label="Dest Address" required>
              <Input required value={ruleForm.destAddress} onChange={(e) => setRuleForm({ ...ruleForm, destAddress: e.target.value })} placeholder="10.10.30.15/32" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Service / Port" required>
              <Input required value={ruleForm.servicePort} onChange={(e) => setRuleForm({ ...ruleForm, servicePort: e.target.value })} placeholder="TCP/443" />
            </Field>
            <Field label="Ticket / CR">
              <Input value={ruleForm.ticketNumber} onChange={(e) => setRuleForm({ ...ruleForm, ticketNumber: e.target.value })} placeholder="CR-2026-041" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Aplikasi Terkait">
              <Select value={ruleForm.applicationId} onChange={(e) => setRuleForm({ ...ruleForm, applicationId: e.target.value })}>
                <option value="">— Opsional —</option>
                {applications.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </Select>
            </Field>
            <Field label="Tanggal Review">
              <Input type="date" value={ruleForm.reviewDueDate} onChange={(e) => setRuleForm({ ...ruleForm, reviewDueDate: e.target.value })} />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRuleModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Rule"}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah VPN */}
      <Modal open={vpnModalOpen} onClose={() => setVpnModalOpen(false)} title="Tambah VPN Tunnel">
        <form onSubmit={submitVpn} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nama Tunnel" required>
              <Input required value={vpnForm.name} onChange={(e) => setVpnForm({ ...vpnForm, name: e.target.value })} placeholder="VPN-HQ-TO-DR" />
            </Field>
            <Field label="Tipe VPN">
              <Select value={vpnForm.vpnType} onChange={(e) => setVpnForm({ ...vpnForm, vpnType: e.target.value })}>
                <option value="IPSEC_S2S">IPSec Site-to-Site</option>
                <option value="WIREGUARD">WireGuard</option>
                <option value="SSL_VPN">SSL VPN</option>
                <option value="L2TP">L2TP</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Local Gateway">
              <Input value={vpnForm.localGateway} onChange={(e) => setVpnForm({ ...vpnForm, localGateway: e.target.value })} placeholder="203.0.113.10" />
            </Field>
            <Field label="Remote Gateway">
              <Input value={vpnForm.remoteGateway} onChange={(e) => setVpnForm({ ...vpnForm, remoteGateway: e.target.value })} placeholder="198.51.100.20" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Local Subnets">
              <Input value={vpnForm.localSubnets} onChange={(e) => setVpnForm({ ...vpnForm, localSubnets: e.target.value })} placeholder="10.10.0.0/16" />
            </Field>
            <Field label="Remote Subnets">
              <Input value={vpnForm.remoteSubnets} onChange={(e) => setVpnForm({ ...vpnForm, remoteSubnets: e.target.value })} placeholder="10.20.0.0/16" />
            </Field>
          </div>
          <Field label="Enkripsi / Proposal">
            <Input value={vpnForm.encryptionInfo} onChange={(e) => setVpnForm({ ...vpnForm, encryptionInfo: e.target.value })} />
          </Field>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVpnModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Simpan VPN"}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        title={confirmDelete?.type === "rule" ? "Hapus Firewall Rule" : "Hapus VPN Tunnel"}
        message={
          confirmDelete?.type === "rule"
            ? `Yakin ingin menghapus firewall rule "${confirmDelete.label}"?`
            : `Yakin ingin menghapus VPN tunnel "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel="Hapus"
        loading={deleting}
      />
    </div>
  );
}
