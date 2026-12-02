import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listRacks, listSites } from "@/services/cmdb.service";
import { SitesRacksClient } from "@/components/cmdb/sites-racks-client";

export const dynamic = "force-dynamic";

export default async function SitesPage() {
  const ctx = await requireSession();
  const [sites, racks] = await Promise.all([listSites(), listRacks()]);

  const serializedRacks = racks.map((r) => ({
    ...r,
    powerCapKw: r.powerCapKw ? r.powerCapKw.toString() : null,
  }));

  return (
    <SitesRacksClient
      sites={sites}
      racks={serializedRacks}
      canWrite={hasPermission(ctx.user.role, "cmdb:write")}
    />
  );
}
