import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listAssets, listLicenses, listRacks, listSites } from "@/services/cmdb.service";
import { AssetsClient } from "@/components/cmdb/assets-client";

export const dynamic = "force-dynamic";

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  const [{ items: assets }, licenses, sites, racks] = await Promise.all([
    listAssets({ take: 200 }),
    listLicenses(),
    listSites(),
    listRacks(),
  ]);

  const serializedAssets = assets.map((a) => ({
    ...a,
    warrantyExpiry: a.warrantyExpiry ? a.warrantyExpiry.toISOString() : null,
    eolDate: a.eolDate ? a.eolDate.toISOString() : null,
  }));

  const serializedLicenses = licenses.map((l) => ({
    ...l,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
  }));

  return (
    <AssetsClient
      assets={serializedAssets}
      licenses={serializedLicenses}
      sites={sites.map((s) => ({ id: s.id, code: s.code, name: s.name }))}
      racks={racks.map((r) => ({
        id: r.id,
        siteId: r.siteId,
        code: r.code,
        name: r.name,
        totalUnits: r.totalUnits,
      }))}
      canWrite={hasPermission(ctx.user.role, "cmdb:write")}
      initialSearch={sp.q || ""}
    />
  );
}
