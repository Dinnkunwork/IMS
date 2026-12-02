import { hasPermission } from "@/lib/auth/rbac";
import { requireSession } from "@/lib/auth/session";
import { listUsers } from "@/services/admin.service";
import { SettingsClient } from "@/components/admin/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await requireSession();
  const canManageUsers = hasPermission(ctx.user.role, "users:manage");
  const users = canManageUsers ? await listUsers() : [];

  return (
    <SettingsClient
      currentUser={ctx.user}
      users={users.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      }))}
      canManageUsers={canManageUsers}
    />
  );
}
