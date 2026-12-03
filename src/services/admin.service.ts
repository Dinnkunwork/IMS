import { hash as argon2Hash } from "@node-rs/argon2";
import { UserRole } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/utils";
import type { userCreateSchema, userUpdateSchema } from "@/types/schemas";

export async function listUsers() {
  return prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      department: true,
      isActive: true,
      twoFactorEnabled: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
}

export async function createUser(
  data: z.infer<typeof userCreateSchema>,
  actor: AuditActorContext
) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    throw new ConflictError("EMAIL_EXISTS", `Email "${data.email}" sudah terdaftar.`);
  }

  const passwordHash = await argon2Hash(data.password, {
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        role: data.role,
        department: data.department ?? null,
        isActive: true,
        emailVerified: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        department: true,
        isActive: true,
        twoFactorEnabled: true,
        createdAt: true,
      },
    });

    await tx.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: passwordHash,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_CREATE",
        module: "USER",
        entityId: user.id,
        entityLabel: `${user.email} (${user.role})`,
      },
      tx
    );
    return user;
  });
}

export async function updateUser(
  id: string,
  data: z.infer<typeof userUpdateSchema>,
  actor: AuditActorContext
) {
  if (id === actor.actorId && data.isActive === false) {
    throw new ValidationError("Anda tidak dapat menonaktifkan akun Anda sendiri.");
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError("Pengguna");

  const passwordHash = data.password
    ? await argon2Hash(data.password, { memoryCost: 65536, timeCost: 3, parallelism: 1 })
    : null;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.role !== undefined ? { role: data.role } : {}),
        ...(data.department !== undefined ? { department: data.department } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        department: true,
        isActive: true,
        twoFactorEnabled: true,
      },
    });

    if (passwordHash) {
      await tx.account.updateMany({
        where: { userId: id, providerId: "credential" },
        data: { password: passwordHash },
      });
      await tx.session.deleteMany({ where: { userId: id } });
    }

    if (data.isActive === false) {
      // Revoke seluruh sesi aktif secara instan saat user dinonaktifkan
      await tx.session.deleteMany({ where: { userId: id } });
    }

    await recordAuditLog(
      {
        actor,
        action:
          data.isActive === false
            ? "USER_DEACTIVATED"
            : passwordHash
              ? "USER_PASSWORD_RESET"
              : data.role && data.role !== existing.role
                ? "USER_ROLE_CHANGED"
                : "USER_UPDATE",
        module: "USER",
        entityId: updated.id,
        entityLabel: updated.email,
        metadata: {
          previousRole: existing.role,
          newRole: updated.role,
          isActive: updated.isActive,
          passwordReset: Boolean(passwordHash),
        },
      },
      tx
    );

    return updated;
  });
}

export async function listAuditLogs(params: {
  actorIdFilter?: string;
  module?: string;
  action?: string;
  skip?: number;
  take?: number;
}) {
  const where = {
    ...(params.actorIdFilter ? { actorId: params.actorIdFilter } : {}),
    ...(params.module ? { module: params.module } : {}),
    ...(params.action ? { action: { contains: params.action, mode: "insensitive" as const } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: params.skip ?? 0,
      take: params.take ?? 50,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { items, total };
}

export function canReadAllAuditLogs(role: UserRole): boolean {
  return role === UserRole.SUPER_ADMIN || role === UserRole.AUDITOR;
}
