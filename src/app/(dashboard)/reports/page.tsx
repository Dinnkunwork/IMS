import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listSites } from "@/services/cmdb.service";
import { listReportHistory } from "@/services/report.service";
import { listRunbooks } from "@/services/runbook.service";
import { ReportsClient } from "@/components/reports/reports-client";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const ctx = await requireSession();
  const canReadSensitive = hasPermission(ctx.user.role, "reports:read_all");
  const [history, sites, runbooks] = await Promise.all([
    listReportHistory({ canReadAll: canReadSensitive }),
    listSites(),
    listRunbooks({ includeUnpublished: hasPermission(ctx.user.role, "runbooks:read_all") }),
  ]);

  return (
    <ReportsClient
      history={history.map((h) => ({
        ...h,
        createdAt: h.createdAt.toISOString(),
      }))}
      sites={sites.map((s) => ({ id: s.id, code: s.code, name: s.name }))}
      runbooks={runbooks.map((r) => ({ id: r.id, title: r.title }))}
      canGenerate={hasPermission(ctx.user.role, "reports:generate")}
      canReadSensitive={canReadSensitive}
      canImport={hasPermission(ctx.user.role, "imports:execute")}
    />
  );
}
