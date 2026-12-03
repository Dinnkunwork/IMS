import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listAssets, listSites, listVms } from "@/services/cmdb.service";
import { listSubnets, listVlans } from "@/services/ipam.service";
import { IpamClient } from "@/components/ipam/ipam-client";

export const dynamic = "force-dynamic";

export default async function IpamPage({
  searchParams,
}: {
  searchParams: Promise<{ subnetId?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  const [vlans, subnets, sites, { items: assets }, { items: vms }] = await Promise.all([
    listVlans(),
    listSubnets(),
    listSites(),
    listAssets({ take: 200 }),
    listVms({ take: 200 }),
  ]);

  return (
    <IpamClient
      vlans={vlans}
      subnets={subnets}
      sites={sites.map((s) => ({ id: s.id, code: s.code, name: s.name }))}
      assets={assets.map((a) => ({ id: a.id, assetTag: a.assetTag, name: a.name }))}
      vms={vms.map((v) => ({ id: v.id, name: v.name }))}
      canWrite={hasPermission(ctx.user.role, "ipam:write")}
      initialSubnetId={sp.subnetId}
    />
  );
}
