"use client";

import React, { useMemo, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { formatDateTimeId } from "@/lib/utils";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";

export interface AuditLogRow {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  module: string;
  entityLabel: string | null;
  ipAddress: string | null;
  createdAt: string;
}

function csvEscape(val: string | null | undefined): string {
  const s = (val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export function AuditLogsClient({
  logs,
  total,
  showAll,
}: {
  logs: AuditLogRow[];
  total: number;
  showAll: boolean;
}) {
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const modules = useMemo(
    () => Array.from(new Set(logs.map((l) => l.module))).sort(),
    [logs]
  );
  const actions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return logs.filter((log) => {
      if (moduleFilter && log.module !== moduleFilter) return false;
      if (actionFilter && log.action !== actionFilter) return false;
      if (fromTs != null || toTs != null) {
        const ts = new Date(log.createdAt).getTime();
        if (fromTs != null && ts < fromTs) return false;
        if (toTs != null && ts > toTs) return false;
      }
      if (!q) return true;
      return (
        log.actorEmail.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        (log.entityLabel?.toLowerCase().includes(q) ?? false) ||
        (log.ipAddress?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, search, moduleFilter, actionFilter, dateFrom, dateTo]);

  function handleExportCsv() {
    const header = ["Timestamp", "Actor Email", "Actor Role", "Module", "Action", "Target", "IP Address"];
    const rows = filtered.map((l) =>
      [
        l.createdAt,
        l.actorEmail,
        l.actorRole,
        l.module,
        l.action,
        l.entityLabel || "",
        l.ipAddress || "",
      ]
        .map(csvEscape)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ims-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function resetFilters() {
    setSearch("");
    setModuleFilter("");
    setActionFilter("");
    setDateFrom("");
    setDateTo("");
  }

  const hasFilters = Boolean(search || moduleFilter || actionFilter || dateFrom || dateTo);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Immutable Audit Log
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {showAll
              ? `Menampilkan ${filtered.length} dari ${logs.length} catatan terbaru (total ${total} log, append-only, field sensitif ter-redaksi).`
              : `Menampilkan ${filtered.length} catatan aktivitas pribadi Anda.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={showAll ? "blue" : "neutral"}>
            {showAll ? "Full Audit Scope" : "Own Actions Only"}
          </Badge>
          <Button size="sm" variant="secondary" onClick={handleExportCsv} disabled={filtered.length === 0}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV ({filtered.length})
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="p-3.5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cari audit log"
              placeholder="Cari email, target, aksi, IP..."
            />
          </div>
          <Select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            aria-label="Filter modul"
          >
            <option value="">Semua Modul</option>
            {modules.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
          <Select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter aksi"
          >
            <option value="">Semua Aksi</option>
            {actions.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Dari tanggal"
            title="Dari tanggal"
          />
          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Sampai tanggal"
              title="Sampai tanggal"
            />
            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetFilters}
                title="Reset filter"
                aria-label="Reset semua filter audit log"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
            <tr>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-4 py-3 font-semibold">Aktor &amp; Role</th>
              <th className="px-4 py-3 font-semibold">Modul</th>
              <th className="px-4 py-3 font-semibold">Aksi</th>
              <th className="px-4 py-3 font-semibold">Target</th>
              <th className="px-4 py-3 font-semibold">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  Tidak ada catatan audit yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-2.5 font-mono-code text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatDateTimeId(log.createdAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{log.actorEmail}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{log.actorRole}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone="neutral">{log.module}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono-code font-semibold text-slate-800 dark:text-slate-200">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.entityLabel || "—"}</td>
                  <td className="px-4 py-2.5 font-mono-code text-slate-500 dark:text-slate-400">
                    {log.ipAddress || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
