import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listAssets, listLicenses, listRacks, listSites } from "@/services/cmdb.service";
import { getCompanyBranding } from "@/services/report.service";
import { AssetsClient } from "@/components/cmdb/assets-client";

export const dynamic = "force-dynamic";

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tab?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  const [{ items: assets }, licenses, sites, racks, branding] = await Promise.all([
    listAssets({ take: 300 }),
    listLicenses(),
    listSites(),
    listRacks(),
    getCompanyBranding(),
  ]);

  const serializedAssets = assets.map((a) => ({
    id: a.id,
    assetTag: a.assetTag,
    name: a.name,
    hostname: a.hostname,
    category: a.category,
    status: a.status,
    environment: a.environment,
    vendor: a.vendor,
    model: a.model,
    serialNumber: a.serialNumber,
    uStart: a.uStart,
    uHeight: a.uHeight,
    warrantyExpiry: a.warrantyExpiry ? a.warrantyExpiry.toISOString() : null,
    eolDate: a.eolDate ? a.eolDate.toISOString() : null,
    picName: a.picName,
    parentAssetId: a.parentAssetId,
    parentAsset: a.parentAsset,
    componentSpec: (a.componentSpec as Record<string, unknown> | null) ?? null,
    labelRequirePassword: a.labelRequirePassword,
    hasCustomLabelPassword: Boolean(a.labelAccessPasswordHash),
    site: a.site,
    rack: a.rack,
    physicalServer: a.physicalServer,
    ipAllocations: a.ipAllocations,
    _count: a._count,
  }));

  const serializedLicenses = licenses.map((l) => ({
    id: l.id,
    name: l.name,
    vendor: l.vendor,
    category: l.category,
    version: l.version,
    licenseType: l.licenseType,
    quantity: l.quantity,
    seatsUsed: l.seatsUsed,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    poNumber: l.poNumber,
    asset: l.asset,
  }));

  const initialTab =
    sp.tab === "components" || sp.tab === "licenses" ? sp.tab : "assets";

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
      companyName={branding.companyName}
      canWrite={hasPermission(ctx.user.role, "cmdb:write")}
      initialSearch={sp.q || ""}
      initialTab={initialTab}
    />
  );
}
