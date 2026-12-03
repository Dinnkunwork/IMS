import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { canReadAllAuditLogs, listAuditLogs } from "@/services/admin.service";
import { AuditLogsClient } from "@/components/admin/audit-logs-client";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  const ctx = await requireSession();
  if (!hasPermission(ctx.user.role, "audit:read_own")) {
    redirect("/");
  }

  const showAll = canReadAllAuditLogs(ctx.user.role);
  const { items, total } = await listAuditLogs({
    actorIdFilter: showAll ? undefined : ctx.user.id,
    take: 500,
  });

  return (
    <AuditLogsClient
      logs={items.map((l) => ({
        id: l.id,
        actorEmail: l.actorEmail,
        actorRole: l.actorRole,
        action: l.action,
        module: l.module,
        entityLabel: l.entityLabel,
        ipAddress: l.ipAddress,
        createdAt: l.createdAt.toISOString(),
      }))}
      total={total}
      showAll={showAll}
    />
  );
}
