import { AssetCategory } from "@prisma/client";
import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listAssets, listVms } from "@/services/cmdb.service";
import { VmsClient } from "@/components/cmdb/vms-client";

export const dynamic = "force-dynamic";

export default async function VmsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  const [{ items: vms }, { items: hosts }] = await Promise.all([
    listVms({ take: 200 }),
    listAssets({ category: AssetCategory.PHYSICAL_SERVER, take: 200 }),
  ]);

  return (
    <VmsClient
      vms={vms}
      physicalHosts={hosts.map((h) => ({ id: h.id, assetTag: h.assetTag, name: h.name }))}
      canWrite={hasPermission(ctx.user.role, "cmdb:write")}
      initialSearch={sp.q || ""}
    />
  );
}
