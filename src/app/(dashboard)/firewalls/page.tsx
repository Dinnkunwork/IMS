import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listApplications, listSites } from "@/services/cmdb.service";
import { listFirewalls } from "@/services/firewall.service";
import { FirewallsClient } from "@/components/firewalls/firewalls-client";

export const dynamic = "force-dynamic";

export default async function FirewallsPage() {
  const ctx = await requireSession();
  const [firewalls, sites, applications] = await Promise.all([
    listFirewalls(),
    listSites(),
    listApplications(),
  ]);

  const serialized = firewalls.map((fw) => ({
    ...fw,
    lastConfigSyncAt: fw.lastConfigSyncAt ? fw.lastConfigSyncAt.toISOString() : null,
  }));

  return (
    <FirewallsClient
      firewalls={serialized}
      sites={sites.map((s) => ({ id: s.id, code: s.code, name: s.name }))}
      applications={applications.map((a) => ({ id: a.id, code: a.code, name: a.name }))}
      canWrite={hasPermission(ctx.user.role, "firewall:write")}
      canDownloadBackup={hasPermission(ctx.user.role, "firewall:backup_download")}
    />
  );
}
