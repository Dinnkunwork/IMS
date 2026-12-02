import { AssetCategory } from "@prisma/client";
import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listApplications, listAssets, listVms } from "@/services/cmdb.service";
import { ApplicationsClient } from "@/components/cmdb/applications-client";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const ctx = await requireSession();
  const [applications, { items: vms }, { items: assets }] = await Promise.all([
    listApplications(),
    listVms({ take: 200 }),
    listAssets({ category: AssetCategory.PHYSICAL_SERVER, take: 200 }),
  ]);

  return (
    <ApplicationsClient
      applications={applications}
      vms={vms.map((v) => ({ id: v.id, name: v.name }))}
      assets={assets.map((a) => ({ id: a.id, assetTag: a.assetTag, name: a.name }))}
      canWrite={hasPermission(ctx.user.role, "cmdb:write")}
    />
  );
}
