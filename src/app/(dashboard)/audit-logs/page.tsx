import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { formatDateTimeId } from "@/lib/utils";
import { canReadAllAuditLogs, listAuditLogs } from "@/services/admin.service";
import { Badge, Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  const ctx = await requireSession();
  if (!hasPermission(ctx.user.role, "audit:read_own")) {
    redirect("/");
  }

  const showAll = canReadAllAuditLogs(ctx.user.role);
  const { items, total } = await listAuditLogs({
    actorIdFilter: showAll ? undefined : ctx.user.id,
    take: 100,
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Immutable Audit Log
          </h1>
          <p className="text-xs text-slate-500">
            {showAll
              ? `Menampilkan ${items.length} dari ${total} catatan aktivitas seluruh pengguna (append-only, field sensitif ter-redaksi).`
              : `Menampilkan ${items.length} catatan aktivitas pribadi Anda.`}
          </p>
        </div>
        <Badge tone={showAll ? "blue" : "neutral"}>
          {showAll ? "Full Audit Scope" : "Own Actions Only"}
        </Badge>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
              <th className="px-4 py-3 font-semibold">Aktor &amp; Role</th>
              <th className="px-4 py-3 font-semibold">Modul</th>
              <th className="px-4 py-3 font-semibold">Aksi</th>
              <th className="px-4 py-3 font-semibold">Target</th>
              <th className="px-4 py-3 font-semibold">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  Belum ada catatan audit.
                </td>
              </tr>
            ) : (
              items.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono-code text-slate-500 whitespace-nowrap">
                    {formatDateTimeId(log.createdAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{log.actorEmail}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{log.actorRole}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone="neutral">{log.module}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono-code font-semibold text-slate-800">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{log.entityLabel || "—"}</td>
                  <td className="px-4 py-2.5 font-mono-code text-slate-500">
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
