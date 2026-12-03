import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listApplications, listAssets, listVms } from "@/services/cmdb.service";
import { listCredentials } from "@/services/vault.service";
import { VaultClient } from "@/components/vault/vault-client";

export const dynamic = "force-dynamic";

export default async function VaultPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [ctx, sp] = await Promise.all([requireSession(), searchParams]);
  if (!hasPermission(ctx.user.role, "vault:read_meta")) {
    redirect("/");
  }

  const [credentials, { items: assets }, { items: vms }, applications] = await Promise.all([
    listCredentials({}),
    listAssets({ take: 200 }),
    listVms({ take: 200 }),
    listApplications(),
  ]);

  const serialized = credentials.map((c) => ({
    ...c,
    lastRotatedAt: c.lastRotatedAt ? c.lastRotatedAt.toISOString() : null,
    nextRotationAt: c.nextRotationAt ? c.nextRotationAt.toISOString() : null,
    expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
  }));

  return (
    <VaultClient
      credentials={serialized}
      assets={assets.map((a) => ({ id: a.id, assetTag: a.assetTag, name: a.name }))}
      vms={vms.map((v) => ({ id: v.id, name: v.name }))}
      applications={applications.map((a) => ({ id: a.id, code: a.code, name: a.name }))}
      canWrite={hasPermission(ctx.user.role, "vault:write")}
      canReveal={hasPermission(ctx.user.role, "vault:reveal")}
      initialSearch={sp.q || ""}
    />
  );
}
