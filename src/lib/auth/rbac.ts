import { UserRole } from "@prisma/client";
import { ForbiddenError } from "@/lib/utils";

export type Permission =
  | "dashboard:read"
  | "cmdb:read"
  | "cmdb:write"
  | "ipam:read"
  | "ipam:write"
  | "firewall:read"
  | "firewall:write"
  | "firewall:backup_download"
  | "runbooks:read_published"
  | "runbooks:read_all"
  | "runbooks:write"
  | "vault:read_meta"
  | "vault:write"
  | "vault:reveal"
  | "reports:read_basic"
  | "reports:read_all"
  | "reports:generate"
  | "imports:execute"
  | "audit:read_own"
  | "audit:read_all"
  | "users:read"
  | "users:manage"
  | "settings:read"
  | "settings:write";

const ALL_PERMISSIONS: Permission[] = [
  "dashboard:read",
  "cmdb:read",
  "cmdb:write",
  "ipam:read",
  "ipam:write",
  "firewall:read",
  "firewall:write",
  "firewall:backup_download",
  "runbooks:read_published",
  "runbooks:read_all",
  "runbooks:write",
  "vault:read_meta",
  "vault:write",
  "vault:reveal",
  "reports:read_basic",
  "reports:read_all",
  "reports:generate",
  "imports:execute",
  "audit:read_own",
  "audit:read_all",
  "users:read",
  "users:manage",
  "settings:read",
  "settings:write",
];

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  [UserRole.SUPER_ADMIN]: new Set(ALL_PERMISSIONS),
  [UserRole.INFRA_ENGINEER]: new Set<Permission>([
    "dashboard:read",
    "cmdb:read",
    "cmdb:write",
    "ipam:read",
    "ipam:write",
    "firewall:read",
    "firewall:write",
    "firewall:backup_download",
    "runbooks:read_published",
    "runbooks:read_all",
    "runbooks:write",
    "vault:read_meta",
    "vault:write",
    "vault:reveal",
    "reports:read_basic",
    "reports:read_all",
    "reports:generate",
    "imports:execute",
    "audit:read_own",
  ]),
  [UserRole.VIEWER]: new Set<Permission>([
    "dashboard:read",
    "cmdb:read",
    "ipam:read",
    "firewall:read",
    "runbooks:read_published",
    "reports:read_basic",
  ]),
  [UserRole.AUDITOR]: new Set<Permission>([
    "dashboard:read",
    "cmdb:read",
    "ipam:read",
    "firewall:read",
    "firewall:backup_download",
    "runbooks:read_published",
    "runbooks:read_all",
    "vault:read_meta",
    "reports:read_basic",
    "reports:read_all",
    "reports:generate",
    "audit:read_own",
    "audit:read_all",
    "settings:read",
  ]),
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role];
  return perms ? perms.has(permission) : false;
}

export function assertPermission(role: UserRole, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new ForbiddenError(
      `Role ${role} tidak memiliki hak akses "${permission}".`
    );
  }
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case UserRole.SUPER_ADMIN:
      return "Super Admin";
    case UserRole.INFRA_ENGINEER:
      return "Infra Engineer";
    case UserRole.VIEWER:
      return "Viewer / Operator";
    case UserRole.AUDITOR:
      return "Auditor";
  }
}
