import { headers } from "next/headers";
import { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth/auth";
import { assertPermission, type Permission } from "@/lib/auth/rbac";
import type { AuditActorContext } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { UnauthorizedError } from "@/lib/utils";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  department: string | null;
  isActive: boolean;
  twoFactorEnabled: boolean;
}

export interface ActionContext {
  user: SessionUser;
  actor: AuditActorContext;
}

export function extractRequestMeta(hdrs: Headers): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = hdrs.get("x-forwarded-for");
  const ipAddress = forwarded
    ? forwarded.split(",")[0]?.trim() || null
    : hdrs.get("x-real-ip") || null;
  const userAgent = hdrs.get("user-agent") || null;
  return { ipAddress, userAgent };
}

/**
 * Memverifikasi sesi aktif dari database secara real-time (memastikan role & isActive selalu segar).
 */
export async function getCurrentSession(requestHeaders?: Headers): Promise<ActionContext | null> {
  const hdrs = requestHeaders ?? (await headers());
  const sessionResult = await auth.api.getSession({ headers: hdrs });
  if (!sessionResult?.user?.id) {
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: sessionResult.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      department: true,
      isActive: true,
      twoFactorEnabled: true,
    },
  });

  if (!dbUser || !dbUser.isActive) {
    return null;
  }

  const { ipAddress, userAgent } = extractRequestMeta(hdrs);

  return {
    user: dbUser,
    actor: {
      actorId: dbUser.id,
      actorEmail: dbUser.email,
      actorRole: dbUser.role,
      ipAddress,
      userAgent,
    },
  };
}

export async function requireSession(requestHeaders?: Headers): Promise<ActionContext> {
  const ctx = await getCurrentSession(requestHeaders);
  if (!ctx) {
    throw new UnauthorizedError();
  }
  return ctx;
}

export async function requirePermission(
  permission: Permission,
  requestHeaders?: Headers
): Promise<ActionContext> {
  const ctx = await requireSession(requestHeaders);
  assertPermission(ctx.user.role, permission);
  return ctx;
}
