import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listApplications, listAssets, listVms } from "@/services/cmdb.service";
import { listRunbooks } from "@/services/runbook.service";
import { RunbooksClient } from "@/components/runbooks/runbooks-client";

export const dynamic = "force-dynamic";

export default async function RunbooksPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  const includeUnpublished = hasPermission(ctx.user.role, "runbooks:read_all");

  const [runbooks, { items: assets }, { items: vms }, applications] = await Promise.all([
    listRunbooks({ includeUnpublished }),
    listAssets({ take: 200 }),
    listVms({ take: 200 }),
    listApplications(),
  ]);

  const serialized = runbooks.map((r) => ({
    ...r,
    nextReviewAt: r.nextReviewAt ? r.nextReviewAt.toISOString() : null,
    updatedAt: r.updatedAt.toISOString(),
  }));

  return (
    <RunbooksClient
      runbooks={serialized}
      assets={assets.map((a) => ({ id: a.id, assetTag: a.assetTag, name: a.name }))}
      vms={vms.map((v) => ({ id: v.id, name: v.name }))}
      applications={applications.map((a) => ({ id: a.id, code: a.code, name: a.name }))}
      canWrite={hasPermission(ctx.user.role, "runbooks:write")}
      initialSelectedId={sp.id}
    />
  );
}
