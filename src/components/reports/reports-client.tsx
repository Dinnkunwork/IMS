"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Upload,
} from "lucide-react";
import { formatDateTimeId } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Tabs,
  type TabItem,
} from "@/components/ui/primitives";

export interface ReportHistoryRow {
  id: string;
  reportType: string;
  format: string;
  title: string;
  fileSizeBytes: number;
  createdAt: string;
  generatedBy: { name: string; email: string };
}

interface BulkPreviewResponse {
  module: string;
  summary: { total: number; valid: number; errors: number };
  rows: Array<{
    rowNumber: number;
    status: "VALID" | "ERROR";
    errors: string[];
    data: Record<string, unknown>;
  }>;
}

const REPORT_TYPES = [
  {
    value: "ASSET_INVENTORY",
    label: "1. Rekap Aset Infrastruktur & Lisensi",
    desc: "Seluruh perangkat fisik (Server, Switch, Router, Storage, UPS) + Lisensi.",
    sensitive: false,
  },
  {
    value: "ASSET_COMPONENTS",
    label: "2. Inventaris Komponen Hardware & Spare Parts",
    desc: "Daftar RAM, SSD/NVMe, HDD, NIC/SFP+, PSU, dan CPU (terpasang di server maupun stok spare).",
    sensitive: false,
  },
  {
    value: "SOFTWARE_LICENSES",
    label: "3. Inventaris Software & Lisensi Infrastruktur",
    desc: "Rekap lisensi OS, Hypervisor, Database, Security, pemakaian kursi (seats), dan masa berlaku.",
    sensitive: false,
  },
  {
    value: "SERVER_VM_CAPACITY",
    label: "4. Daftar Physical Server & Virtual Machine",
    desc: "Inventaris host fisik beserta seluruh VM yang berjalan di atasnya.",
    sensitive: false,
  },
  {
    value: "IPAM_ALLOCATION",
    label: "5. Laporan Alokasi IP & Subnet (IPAM)",
    desc: "Utilisasi setiap subnet/VLAN dan detail alokasi IP.",
    sensitive: false,
  },
  {
    value: "FIREWALL_AUDIT",
    label: "6. Laporan Audit Firewall Rules & VPN",
    desc: "Policy aktif/non-aktif, highlight ANY→ANY ALLOW, tanpa ticket, & VPN.",
    sensitive: true,
  },
  {
    value: "EXPIRY_COMPLIANCE",
    label: "7. Laporan Expiry & Compliance",
    desc: "Garansi/EOL, lisensi, jadwal rotasi kredensial (metadata), & review runbook.",
    sensitive: true,
  },
  {
    value: "RUNBOOK_EXPORT",
    label: "8. Export Dokumen Runbook ke PDF",
    desc: "Dokumen Runbook formal siap cetak/arsip lengkap dengan kop & tanda tangan.",
    sensitive: false,
  },
] as const;

export function ReportsClient({
  history,
  sites,
  runbooks,
  canGenerate,
  canReadSensitive,
  canImport,
}: {
  history: ReportHistoryRow[];
  sites: Array<{ id: string; code: string; name: string }>;
  runbooks: Array<{ id: string; title: string }>;
  canGenerate: boolean;
  canReadSensitive: boolean;
  canImport: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"generate" | "history" | "import">("generate");

  // Report Generator state
  const [reportType, setReportType] = useState<string>("ASSET_INVENTORY");
  const [format, setFormat] = useState<"PDF" | "XLSX">("PDF");
  const [siteId, setSiteId] = useState("");
  const [environment, setEnvironment] = useState("");
  const [expiryDays, setExpiryDays] = useState("90");
  const [runbookId, setRunbookId] = useState(runbooks[0]?.id ?? "");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [lastDownloadUrl, setLastDownloadUrl] = useState<string | null>(null);

  // Bulk Import state
  const [importModule, setImportModule] = useState("assets");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BulkPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setGenError(null);
    setLastDownloadUrl(null);
    try {
      const res = await fetch("/api/v1/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportType,
          format: reportType === "RUNBOOK_EXPORT" ? "PDF" : format,
          siteId: siteId || null,
          environment: environment || null,
          expiryDays: Number(expiryDays) || 90,
          runbookId: reportType === "RUNBOOK_EXPORT" ? runbookId : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setGenError(json.error?.message || "Gagal menghasilkan laporan.");
        return;
      }
      setLastDownloadUrl(json.data.downloadUrl);
      router.refresh();
    } finally {
      setGenerating(false);
    }
  }

  async function handleImportPreview() {
    if (!importFile) return;
    setPreviewLoading(true);
    setImportErr(null);
    setImportMsg(null);
    try {
      const fd = new FormData();
      fd.append("module", importModule);
      fd.append("file", importFile);
      const res = await fetch("/api/v1/imports/preview", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setImportErr(json.error?.message || "Gagal membaca file import.");
        return;
      }
      setPreview(json.data);
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleImportCommit() {
    if (!importFile) return;
    setCommitLoading(true);
    setImportErr(null);
    try {
      const fd = new FormData();
      fd.append("module", importModule);
      fd.append("file", importFile);
      const res = await fetch("/api/v1/imports/commit", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setImportErr(json.error?.message || "Gagal menyimpan data bulk import.");
        return;
      }
      setImportMsg(
        `Bulk import ${json.data.module} selesai: ${json.data.importedCount} baris berhasil diimpor, ${json.data.skippedCount} dilewati (duplikat), ${json.data.invalidRows} tidak valid.`
      );
      setPreview(null);
      setImportFile(null);
      router.refresh();
    } finally {
      setCommitLoading(false);
    }
  }

  const availableReports = REPORT_TYPES.filter((r) => !r.sensitive || canReadSensitive);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FileBarChart2 className="h-5 w-5 text-slate-800" />
          Dokumen Report Aset &amp; Bulk Import
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Generator PDF formal (kop perusahaan &amp; blok pengesahan), Excel multi-sheet, arsip MinIO, serta migrasi data massal Excel/CSV.
        </p>
      </div>

      {/* Tabs */}
      <Tabs
        ariaLabel="Tab dokumen report dan bulk import"
        value={tab}
        onChange={setTab}
        items={[
          { value: "generate", label: "Generator Report" },
          { value: "history", label: "Arsip Report", count: history.length },
          ...(canImport
            ? [{ value: "import" as const, label: "Bulk Import (Excel / CSV)" }]
            : []),
        ] satisfies TabItem<"generate" | "history" | "import">[]}
      />

      {/* TAB 1: GENERATOR */}
      {tab === "generate" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 grid gap-3 sm:grid-cols-2">
            {availableReports.map((r) => {
              const active = reportType === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setReportType(r.value)}
                  className={`rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                      : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="text-xs font-bold">{r.label}</div>
                  <p className={`mt-1 text-[11px] ${active ? "text-slate-300 dark:text-slate-600" : "text-slate-500 dark:text-slate-400"}`}>
                    {r.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <Card className="lg:col-span-5 p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              Konfigurasi &amp; Filter Cetak
            </h2>
            {!canGenerate ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Role Anda hanya dapat mengunduh arsip report yang sudah dibuat pada tab &ldquo;Arsip Report&rdquo;.
              </p>
            ) : (
              <form onSubmit={handleGenerate} className="space-y-3">
                {reportType !== "RUNBOOK_EXPORT" ? (
                  <>
                    <Field label="Format Dokumen">
                      <Select value={format} onChange={(e) => setFormat(e.target.value as "PDF" | "XLSX")}>
                        <option value="PDF">PDF Formal (Kop + Tabel + Tanda Tangan)</option>
                        <option value="XLSX">Excel (.xlsx Multi-Sheet untuk Olah Data)</option>
                      </Select>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Filter Site">
                        <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                          <option value="">Semua Site</option>
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Filter Environment">
                        <Select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                          <option value="">Semua Env</option>
                          <option value="PRODUCTION">Production</option>
                          <option value="STAGING">Staging</option>
                          <option value="DR">DR</option>
                          <option value="MANAGEMENT">Management</option>
                        </Select>
                      </Field>
                    </div>
                    {reportType === "EXPIRY_COMPLIANCE" && (
                      <Field label="Horizon Expiry (Hari ke depan)">
                        <Input
                          type="number"
                          min={7}
                          max={365}
                          value={expiryDays}
                          onChange={(e) => setExpiryDays(e.target.value)}
                        />
                      </Field>
                    )}
                  </>
                ) : (
                  <Field label="Pilih Dokumen Runbook" required>
                    <Select required value={runbookId} onChange={(e) => setRunbookId(e.target.value)}>
                      <option value="">— Pilih Runbook —</option>
                      {runbooks.map((rb) => (
                        <option key={rb.id} value={rb.id}>{rb.title}</option>
                      ))}
                    </Select>
                  </Field>
                )}

                {genError && (
                  <div className="rounded border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                    {genError}
                  </div>
                )}

                {lastDownloadUrl && (
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-4 w-4" /> Dokumen siap &amp; diarsipkan!
                    </span>
                    <a
                      href={lastDownloadUrl}
                      className="font-semibold underline text-emerald-900"
                    >
                      Unduh Sekarang
                    </a>
                  </div>
                )}

                <Button type="submit" disabled={generating} className="w-full">
                  {format === "PDF" || reportType === "RUNBOOK_EXPORT" ? (
                    <FileText className="h-4 w-4" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                  {generating ? "Membuat & Mengarsipkan ke MinIO..." : "Generate & Arsipkan Report"}
                </Button>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: HISTORY */}
      {tab === "history" && (
        history.length === 0 ? (
          <EmptyState
            title="Belum ada Arsip Report"
            description="Report yang dihasilkan akan otomatis disimpan ke MinIO agar dapat diunduh ulang oleh manajemen/auditor."
          />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Judul Dokumen</th>
                  <th className="px-4 py-3 font-semibold">Format</th>
                  <th className="px-4 py-3 font-semibold">Ukuran</th>
                  <th className="px-4 py-3 font-semibold">Dibuat Oleh &amp; Waktu</th>
                  <th className="px-4 py-3 text-right font-semibold">Unduh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{h.title}</td>
                    <td className="px-4 py-3">
                      <Badge tone={h.format === "PDF" ? "red" : "green"}>{h.format}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono-code text-slate-600 dark:text-slate-400">
                      {(h.fileSizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <div>{h.generatedBy.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{formatDateTimeId(h.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={`/api/v1/reports/${h.id}/download`}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" /> Unduh
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {/* TAB 3: BULK IMPORT */}
      {tab === "import" && canImport && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Bulk Import Wizard (Excel `.xlsx` / `.csv`)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unduh template Excel, isi data inventaris lama, lalu jalankan Dry-Run Preview sebelum commit.
              </p>
            </div>
            <a
              href={`/api/v1/imports/template?module=${importModule}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Unduh Template ({importModule}.xlsx)
            </a>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Modul Target">
              <Select
                value={importModule}
                onChange={(e) => {
                  setImportModule(e.target.value);
                  setPreview(null);
                  setImportMsg(null);
                }}
              >
                <option value="assets">Aset Infrastruktur (Physical Server / Device)</option>
                <option value="vms">VM Server</option>
                <option value="subnets">IPAM Subnets (CIDR)</option>
                <option value="applications">Aplikasi / Service</option>
              </Select>
            </Field>
            <Field label="Upload File (.xlsx atau .csv, maks 10 MB)">
              <Input
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] || null);
                  setPreview(null);
                  setImportMsg(null);
                }}
                className="pt-1.5"
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={!importFile || previewLoading}
              onClick={handleImportPreview}
            >
              <Upload className="h-3.5 w-3.5" />
              {previewLoading ? "Memvalidasi..." : "1. Dry-Run Preview"}
            </Button>
          </div>

          {importErr && (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {importErr}
            </div>
          )}

          {importMsg && (
            <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {importMsg}
            </div>
          )}

          {preview && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Hasil Validasi ({preview.summary.total} baris)
                </span>
                <div className="flex gap-2">
                  <Badge tone="green">{preview.summary.valid} Valid</Badge>
                  <Badge tone="red">{preview.summary.errors} Error</Badge>
                </div>
              </div>

              <div className="max-h-60 overflow-auto rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 text-slate-600 dark:text-slate-400 sticky top-0">
                    <tr>
                      <th className="px-3 py-1.5">Baris</th>
                      <th className="px-3 py-1.5">Status</th>
                      <th className="px-3 py-1.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-1.5 font-mono-code">#{r.rowNumber}</td>
                        <td className="px-3 py-1.5">
                          <Badge tone={r.status === "VALID" ? "green" : "red"}>{r.status}</Badge>
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 dark:text-slate-400">
                          {r.status === "VALID"
                            ? JSON.stringify(r.data).slice(0, 120)
                            : r.errors.join("; ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <Button
                  disabled={preview.summary.valid === 0 || commitLoading}
                  onClick={handleImportCommit}
                >
                  {commitLoading
                    ? "Mengimpor..."
                    : `2. Commit ${preview.summary.valid} Baris Valid`}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
