"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  KeyRound,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { computeLineDiff } from "@/lib/runbooks/diff";
import { DEFAULT_RUNBOOK_TEMPLATES } from "@/lib/runbooks/templates";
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
  Textarea,
  useToast,
} from "@/components/ui/primitives";
import { MarkdownRenderer } from "@/components/runbooks/markdown-renderer";

export interface RunbookListRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  status: string;
  tags: string[];
  currentVersion: number;
  isTemplate: boolean;
  nextReviewAt: string | null;
  updatedAt: string;
  _count: { revisions: number; attachments: number };
}

interface RunbookDetail {
  id: string;
  slug: string;
  title: string;
  category: string;
  status: string;
  tags: string[];
  contentMarkdown: string;
  currentVersion: number;
  isTemplate: boolean;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  updatedAt: string;
  revisions: Array<{
    id: string;
    version: number;
    title: string;
    contentMarkdown: string;
    changeSummary: string | null;
    createdAt: string;
    author: { id: string; name: string; email: string };
  }>;
  attachments: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    isInlineImage: boolean;
    createdAt: string;
  }>;
  links: Array<{
    id: string;
    assetId: string | null;
    vmId: string | null;
    applicationId: string | null;
    asset: { id: string; assetTag: string; name: string } | null;
    vm: { id: string; name: string } | null;
    application: { id: string; code: string; name: string } | null;
  }>;
  relatedCredentials: Array<{
    id: string;
    title: string;
    type: string;
    environment: string;
    username: string | null;
  }>;
}

const STATUS_BADGE: Record<string, { tone: "green" | "amber" | "neutral" | "red"; label: string }> = {
  PUBLISHED: { tone: "green", label: "Published" },
  DRAFT: { tone: "neutral", label: "Draft" },
  NEEDS_REVIEW: { tone: "amber", label: "Needs Review" },
  ARCHIVED: { tone: "red", label: "Archived" },
};

const CATEGORY_LABELS: Record<string, string> = {
  DEPLOYMENT: "Deployment",
  INCIDENT_TROUBLESHOOTING: "Incident / Troubleshooting",
  BACKUP_RESTORE: "Backup & Restore",
  DISASTER_RECOVERY: "Disaster Recovery (DRP)",
  MAINTENANCE_SOP: "Maintenance SOP",
  ARCHITECTURE_DOC: "Architecture Doc",
  OTHER: "Lainnya",
};

export function RunbooksClient({
  runbooks,
  assets,
  vms,
  applications,
  canWrite,
  initialSelectedId,
}: {
  runbooks: RunbookListRow[];
  assets: Array<{ id: string; assetTag: string; name: string }>;
  vms: Array<{ id: string; name: string }>;
  applications: Array<{ id: string; code: string; name: string }>;
  canWrite: boolean;
  initialSelectedId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(
    initialSelectedId && runbooks.some((r) => r.id === initialSelectedId)
      ? initialSelectedId
      : (runbooks[0]?.id ?? "")
  );
  const [detail, setDetail] = useState<RunbookDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [viewTab, setViewTab] = useState<"view" | "edit" | "history">("view");
  const [compareVersion, setCompareVersion] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { type: "restore"; version: number }
    | { type: "delete_runbook"; title: string }
    | { type: "delete_attachment"; attId: string; fileName: string }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit form state
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("MAINTENANCE_SOP");
  const [editStatus, setEditStatus] = useState("DRAFT");
  const [editContent, setEditContent] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editNextReview, setEditNextReview] = useState("");

  // Create form state
  const [createForm, setCreateForm] = useState({
    title: "",
    category: "MAINTENANCE_SOP",
    status: "DRAFT",
    tagsText: "",
    contentMarkdown: DEFAULT_RUNBOOK_TEMPLATES[4].contentMarkdown,
    nextReviewAt: "",
    linkType: "none" as "none" | "asset" | "vm" | "application",
    linkTargetId: "",
  });

  async function fetchDetail(id: string, signal?: AbortSignal) {
    if (!id) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/v1/runbooks/${id}`, { signal });
      if (res.ok) {
        const json = await res.json();
        const d: RunbookDetail = json.data;
        setDetail(d);
        setEditTitle(d.title);
        setEditCategory(d.category);
        setEditStatus(d.status);
        setEditContent(d.contentMarkdown);
        setEditSummary("");
        setEditNextReview(d.nextReviewAt ? d.nextReviewAt.slice(0, 10) : "");
        setCompareVersion(d.revisions[1]?.version ?? d.revisions[0]?.version ?? null);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        toast.error("Gagal memuat detail runbook.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoadingDetail(false);
      }
    }
  }

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    fetchDetail(selectedId, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return runbooks;
    return runbooks.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.tags.some((t) => t.includes(q))
    );
  }, [runbooks, search]);

  function applyTemplate(slug: string) {
    const tpl = DEFAULT_RUNBOOK_TEMPLATES.find((t) => t.slug === slug);
    if (!tpl) return;
    setCreateForm((prev) => ({
      ...prev,
      title: tpl.title.replace(/^Template SOP — /, "Runbook — "),
      category: tpl.category,
      tagsText: tpl.tags.filter((t) => t !== "template").join(", "),
      contentMarkdown: tpl.contentMarkdown,
    }));
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const links: Array<{ assetId?: string; vmId?: string; applicationId?: string }> = [];
      if (createForm.linkType !== "none" && createForm.linkTargetId) {
        if (createForm.linkType === "asset") links.push({ assetId: createForm.linkTargetId });
        if (createForm.linkType === "vm") links.push({ vmId: createForm.linkTargetId });
        if (createForm.linkType === "application") links.push({ applicationId: createForm.linkTargetId });
      }
      const tags = createForm.tagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/v1/runbooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: createForm.title,
          category: createForm.category,
          status: createForm.status,
          tags,
          contentMarkdown: createForm.contentMarkdown,
          nextReviewAt: createForm.nextReviewAt || null,
          links,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal membuat runbook.");
        return;
      }
      setCreateOpen(false);
      setSelectedId(json.data.id);
      setViewTab("view");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/runbooks/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          category: editCategory,
          status: editStatus,
          contentMarkdown: editContent,
          changeSummary: editSummary || undefined,
          nextReviewAt: editNextReview || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menyimpan perubahan.");
        return;
      }
      await fetchDetail(detail.id);
      setViewTab("view");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function executeConfirmedAction() {
    if (!detail || !confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.type === "restore") {
        const res = await fetch(`/api/v1/runbooks/${detail.id}/restore`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version: confirmAction.version }),
        });
        if (!res.ok) {
          const json = await res.json();
          toast.error(json.error?.message || "Gagal restore revisi.");
          return;
        }
        toast.success(`Runbook berhasil di-restore ke versi v${confirmAction.version}.`);
        setConfirmAction(null);
        await fetchDetail(detail.id);
        setViewTab("view");
        router.refresh();
      } else if (confirmAction.type === "delete_runbook") {
        const res = await fetch(`/api/v1/runbooks/${detail.id}`, { method: "DELETE" });
        if (!res.ok) {
          toast.error("Gagal menghapus runbook.");
          return;
        }
        toast.success(`Runbook "${confirmAction.title}" berhasil diarsipkan.`);
        setConfirmAction(null);
        setDetail(null);
        setSelectedId("");
        router.refresh();
      } else if (confirmAction.type === "delete_attachment") {
        const res = await fetch(`/api/v1/runbooks/attachments/${confirmAction.attId}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          toast.error("Gagal menghapus lampiran.");
          return;
        }
        toast.success(`Lampiran "${confirmAction.fileName}" dihapus dari MinIO.`);
        setConfirmAction(null);
        await fetchDetail(detail.id);
      }
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!detail || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("isInlineImage", String(file.type.startsWith("image/")));

      const res = await fetch(`/api/v1/runbooks/${detail.id}/attachments`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error?.message || "Gagal upload lampiran.");
        return;
      }
      if (file.type.startsWith("image/")) {
        setEditContent((prev) => `${prev}\n\n![${file.name}](/api/v1/runbooks/attachments/${json.data.id})\n`);
      }
      toast.success(`Lampiran "${file.name}" berhasil diunggah.`);
      await fetchDetail(detail.id);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  const compareRev = detail?.revisions.find((r) => r.version === compareVersion) ?? null;
  const diffLines = useMemo(() => {
    if (!detail || !compareRev) return [];
    return computeLineDiff(compareRev.contentMarkdown, detail.contentMarkdown);
  }, [detail, compareRev]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dokumen Runbook Aplikasi &amp; SOP
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Editor Markdown + Diagram Mermaid, Revision History &amp; Diff, Lampiran MinIO, serta relasi CMDB &amp; Vault.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => { setError(null); setCreateOpen(true); }}>
            <Plus className="h-4 w-4" /> Buat Runbook Baru
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-3 space-y-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, kategori, tag..."
          />
          <div className="space-y-2 max-h-[72vh] overflow-y-auto pr-1">
            {filteredList.length === 0 ? (
              <EmptyState
                title="Belum ada Runbook"
                description="Buat SOP Deployment, Incident, Backup, atau DRP dari template bawaan."
              />
            ) : (
              filteredList.map((r) => {
                const active = r.id === selectedId;
                const badge = STATUS_BADGE[r.status] || { tone: "neutral" as const, label: r.status };
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(r.id);
                      setViewTab("view");
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                        : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold leading-snug line-clamp-2">
                        {r.title}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <span className={`font-mono-code text-[10px] ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                        v{r.currentVersion}
                      </span>
                      {r.isTemplate && <Badge tone="purple">Template</Badge>}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Main Viewer / Editor */}
        <div className="lg:col-span-6 space-y-4">
          {loadingDetail ? (
            <Card className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Memuat dokumen runbook...</Card>
          ) : !detail ? (
            <EmptyState
              title="Pilih Dokumen Runbook"
              description="Klik salah satu runbook di daftar kiri untuk membaca, mengedit, atau melihat histori revisi."
            />
          ) : (
            <Card className="p-5 space-y-4">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={viewTab === "view" ? "primary" : "secondary"}
                    onClick={() => setViewTab("view")}
                  >
                    <Eye className="h-3.5 w-3.5" /> Baca
                  </Button>
                  {canWrite && (
                    <Button
                      size="sm"
                      variant={viewTab === "edit" ? "primary" : "secondary"}
                      onClick={() => setViewTab("edit")}
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={viewTab === "history" ? "primary" : "secondary"}
                    onClick={() => setViewTab("history")}
                  >
                    <History className="h-3.5 w-3.5" /> Revisi ({detail.revisions.length})
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => window.print()} title="Cetak / Export PDF">
                    <Printer className="h-3.5 w-3.5" /> Print
                  </Button>
                  {canWrite && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setConfirmAction({ type: "delete_runbook", title: detail.title })
                      }
                      title="Hapus Runbook"
                      aria-label={`Hapus runbook ${detail.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Meta strip */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Badge tone={(STATUS_BADGE[detail.status] || { tone: "neutral" as const }).tone}>
                  {detail.status}
                </Badge>
                <Badge tone="blue">{CATEGORY_LABELS[detail.category] || detail.category}</Badge>
                <span className="font-mono-code">v{detail.currentVersion}</span>
                <span>•</span>
                <span>Update: {formatDateTimeId(detail.updatedAt)}</span>
                {detail.nextReviewAt && (
                  <>
                    <span>•</span>
                    <span>Review: {formatDateId(detail.nextReviewAt)}</span>
                  </>
                )}
              </div>

              {viewTab === "view" && (
                <div className="pt-1">
                  <MarkdownRenderer content={detail.contentMarkdown} />
                </div>
              )}

              {viewTab === "edit" && canWrite && (
                <form onSubmit={submitEdit} className="space-y-3">
                  <Field label="Judul Runbook" required>
                    <Input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                  </Field>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label="Kategori">
                      <Select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Status Review">
                      <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                        <option value="DRAFT">Draft</option>
                        <option value="PUBLISHED">Published</option>
                        <option value="NEEDS_REVIEW">Needs Review</option>
                        <option value="ARCHIVED">Archived</option>
                      </Select>
                    </Field>
                    <Field label="Jadwal Review">
                      <Input type="date" value={editNextReview} onChange={(e) => setEditNextReview(e.target.value)} />
                    </Field>
                  </div>
                  <Field label="Konten Markdown (mendukung ```mermaid, tabel GFM, checklist, code block)" required>
                    <Textarea
                      rows={16}
                      required
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="font-mono-code text-xs leading-relaxed"
                    />
                  </Field>
                  <Field label="Ringkasan Perubahan (untuk Revision History)">
                    <Input
                      value={editSummary}
                      onChange={(e) => setEditSummary(e.target.value)}
                      placeholder="Mis. Tambahkan langkah failover database replica"
                    />
                  </Field>
                  {error && <p className="text-xs text-red-600">{error}</p>}
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="secondary" onClick={() => setViewTab("view")}>Batal</Button>
                    <Button type="submit" disabled={saving}>
                      <Save className="h-3.5 w-3.5" /> {saving ? "Menyimpan..." : "Simpan Revisi Baru"}
                    </Button>
                  </div>
                </form>
              )}

              {viewTab === "history" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    {detail.revisions.map((rev) => (
                      <div
                        key={rev.id}
                        className={`flex items-center justify-between rounded-md border p-2.5 text-xs ${
                          compareVersion === rev.version
                            ? "border-slate-900 bg-slate-50"
                            : "border-slate-200"
                        }`}
                      >
                        <div>
                          <span className="font-mono-code font-bold text-slate-900 dark:text-slate-100">v{rev.version}</span>
                          <span className="ml-2 text-slate-700 dark:text-slate-300">{rev.changeSummary || "—"}</span>
                          <div className="text-[11px] text-slate-500">
                            {rev.author.name} • {formatDateTimeId(rev.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setCompareVersion(rev.version)}
                          >
                            Diff
                          </Button>
                          {canWrite && rev.version !== detail.currentVersion && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setConfirmAction({ type: "restore", version: rev.version })
                              }
                              title="Restore versi ini"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Restore
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {compareRev && (
                    <div className="rounded-lg border border-slate-200 overflow-hidden">
                      <div className="bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Diff: v{compareRev.version} → v{detail.currentVersion} (Saat Ini)
                      </div>
                      <pre className="max-h-72 overflow-auto bg-slate-950 p-3 font-mono-code text-[11px] leading-relaxed">
                        {diffLines.map((line, idx) => (
                          <div
                            key={idx}
                            className={
                              line.type === "added"
                                ? "bg-emerald-950/80 text-emerald-300"
                                : line.type === "removed"
                                  ? "bg-red-950/80 text-red-300"
                                  : "text-slate-400"
                            }
                          >
                            {line.type === "added" ? "+ " : line.type === "removed" ? "- " : "  "}
                            {line.content}
                          </div>
                        ))}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Right Cross-Link & Attachments Panel */}
        <div className="lg:col-span-3 space-y-4">
          {detail && (
            <>
              <Card className="p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" /> Relasi CMDB
                </h3>
                {detail.links.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Belum ditautkan ke aset/VM/aplikasi.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.links.map((l) => (
                      <div key={l.id} className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                        {l.asset && <span>Aset: <strong>{l.asset.assetTag}</strong> — {l.asset.name}</span>}
                        {l.vm && <span>VM: <strong>{l.vm.name}</strong></span>}
                        {l.application && <span>App: <strong>{l.application.code}</strong> — {l.application.name}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" /> Kredensial Terkait
                  </h3>
                  <Link href="/vault" className="text-[11px] font-medium text-slate-700 hover:underline">
                    Vault →
                  </Link>
                </div>
                {detail.relatedCredentials.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tidak ada kredensial tertaut (atau disembunyikan sesuai RBAC).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.relatedCredentials.map((c) => (
                      <Link
                        key={c.id}
                        href="/vault"
                        className="block rounded border border-slate-200 p-2 text-xs hover:bg-slate-50"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{c.title}</div>
                        <div className="font-mono-code text-[11px] text-slate-500">
                          {c.username || c.type} • {c.environment}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5" /> Lampiran MinIO ({detail.attachments.length})
                  </h3>
                  {canWrite && (
                    <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                      <Upload className="h-3 w-3" />
                      {uploading ? "Uploading..." : "Upload"}
                      <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                    </label>
                  )}
                </div>
                {detail.attachments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada file lampiran atau gambar.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs">
                        <a
                          href={`/api/v1/runbooks/attachments/${att.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate font-medium text-sky-700 hover:underline flex items-center gap-1"
                        >
                          <Download className="h-3 w-3 shrink-0" />
                          <span className="truncate">{att.fileName}</span>
                        </a>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: "delete_attachment",
                                attId: att.id,
                                fileName: att.fileName,
                              })
                            }
                            className={`ml-2 rounded p-1 text-slate-500 hover:text-red-600 cursor-pointer dark:text-slate-400 dark:hover:text-red-400 ${FOCUS_RING_CLASS}`}
                            title="Hapus Lampiran"
                            aria-label={`Hapus lampiran ${att.fileName}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Modal Buat Runbook */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Dokumen Runbook Baru"
        description="Gunakan salah satu Template SOP bawaan atau tulis Markdown + Mermaid dari awal."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitCreate} className="space-y-3">
          <Field label="Mulai dari Template SOP (Opsional)">
            <Select defaultValue="" onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">— Pilih Template Bawaan —</option>
              {DEFAULT_RUNBOOK_TEMPLATES.map((t) => (
                <option key={t.slug} value={t.slug}>{t.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Judul Runbook" required>
            <Input
              required
              value={createForm.title}
              onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              placeholder="Runbook Deployment ERP Production"
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Kategori">
              <Select value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={createForm.status} onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="NEEDS_REVIEW">Needs Review</option>
              </Select>
            </Field>
            <Field label="Jadwal Review">
              <Input type="date" value={createForm.nextReviewAt} onChange={(e) => setCreateForm({ ...createForm, nextReviewAt: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tautkan ke CMDB">
              <Select
                value={createForm.linkType}
                onChange={(e) =>
                  setCreateForm({
                    ...createForm,
                    linkType: e.target.value as "none" | "asset" | "vm" | "application",
                    linkTargetId: "",
                  })
                }
              >
                <option value="none">— Opsional —</option>
                <option value="application">Aplikasi / Service</option>
                <option value="vm">VM Server</option>
                <option value="asset">Aset Fisik / Firewall</option>
              </Select>
            </Field>
            {createForm.linkType !== "none" && (
              <Field label="Target">
                <Select value={createForm.linkTargetId} onChange={(e) => setCreateForm({ ...createForm, linkTargetId: e.target.value })}>
                  <option value="">— Pilih —</option>
                  {createForm.linkType === "application" &&
                    applications.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
                  {createForm.linkType === "vm" &&
                    vms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  {createForm.linkType === "asset" &&
                    assets.map((a) => <option key={a.id} value={a.id}>{a.assetTag} — {a.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <Field label="Konten Markdown" required>
            <Textarea
              rows={10}
              required
              value={createForm.contentMarkdown}
              onChange={(e) => setCreateForm({ ...createForm, contentMarkdown: e.target.value })}
              className="font-mono-code text-xs"
            />
          </Field>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Buat Runbook"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
        title={
          confirmAction?.type === "restore"
            ? `Restore ke Versi v${confirmAction.version}`
            : confirmAction?.type === "delete_runbook"
              ? "Arsipkan & Hapus Runbook"
              : "Hapus Lampiran MinIO"
        }
        message={
          confirmAction?.type === "restore"
            ? `Restore konten Runbook ke versi v${confirmAction.version}? Ini akan membuat revisi baru.`
            : confirmAction?.type === "delete_runbook"
              ? `Arsipkan & hapus Runbook "${confirmAction.title}"?`
              : `Hapus lampiran "${confirmAction?.type === "delete_attachment" ? confirmAction.fileName : ""}" dari MinIO?`
        }
        confirmLabel={confirmAction?.type === "restore" ? "Restore" : "Hapus"}
        variant={confirmAction?.type === "restore" ? "primary" : "danger"}
        loading={confirmBusy}
      />
    </div>
  );
}
