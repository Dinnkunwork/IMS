import crypto from "node:crypto";
import { CredentialType, EnvironmentType, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { decryptSecret, encryptSecret } from "@/lib/crypto/envelope";
import { AppError, NotFoundError, ValidationError } from "@/lib/utils";
import {
  validateSecretPayload,
  type credentialCreateSchema,
  type credentialUpdateSchema,
} from "@/types/vault-runbook.schemas";

// Sliding-window in-memory rate limiter untuk endpoint /reveal (maks 30/menit/user)
const REVEAL_WINDOW_MS = 60_000;
const REVEAL_MAX_PER_WINDOW = 30;
const revealTimestamps = new Map<string, number[]>();

export function checkRevealRateLimit(actorKey: string, now = Date.now()): void {
  const cutoff = now - REVEAL_WINDOW_MS;
  const history = (revealTimestamps.get(actorKey) ?? []).filter((ts) => ts > cutoff);
  if (history.length >= REVEAL_MAX_PER_WINDOW) {
    throw new AppError(
      "RATE_LIMITED",
      "Batas maksimal reveal kredensial (30/menit) tercapai. Coba lagi sebentar.",
      429
    );
  }
  history.push(now);
  revealTimestamps.set(actorKey, history);
}

export function resetRevealRateLimitForTest() {
  revealTimestamps.clear();
}

const SAFE_CREDENTIAL_SELECT = {
  id: true,
  title: true,
  type: true,
  environment: true,
  username: true,
  targetHostUrl: true,
  notes: true,
  keyVersion: true,
  lastRotatedAt: true,
  nextRotationAt: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  links: {
    include: {
      asset: { select: { id: true, assetTag: true, name: true, category: true } },
      vm: { select: { id: true, name: true, hostname: true } },
      application: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.CredentialSelect;

export async function listCredentials(filters: {
  search?: string;
  type?: CredentialType;
  environment?: EnvironmentType;
}) {
  return prisma.credential.findMany({
    where: {
      deletedAt: null,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.environment ? { environment: filters.environment } : {}),
      ...(filters.search
        ? {
            OR: [
              { title: { contains: filters.search, mode: "insensitive" } },
              { username: { contains: filters.search, mode: "insensitive" } },
              { targetHostUrl: { contains: filters.search, mode: "insensitive" } },
              { notes: { contains: filters.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: SAFE_CREDENTIAL_SELECT,
    orderBy: [{ updatedAt: "desc" }],
    take: 250,
  });
}

export async function getCredentialMetaById(id: string) {
  const item = await prisma.credential.findFirst({
    where: { id, deletedAt: null },
    select: SAFE_CREDENTIAL_SELECT,
  });
  if (!item) throw new NotFoundError("Kredensial");
  return item;
}

export async function createCredential(
  data: z.infer<typeof credentialCreateSchema>,
  actor: AuditActorContext
) {
  let validatedSecret: Record<string, unknown>;
  try {
    validatedSecret = validateSecretPayload(data.type, data.secretPayload);
  } catch (err) {
    throw new ValidationError(
      err instanceof Error ? err.message : "Format secret tidak valid untuk tipe kredensial ini."
    );
  }

  // Generate ID terlebih dahulu agar AAD (${id}:${type}) terikat erat dengan primary key DB
  const id = `cred_${crypto.randomBytes(12).toString("hex")}`;
  const envelope = encryptSecret(validatedSecret, { entityId: id, entityType: data.type });

  return prisma.$transaction(async (tx) => {
    const created = await tx.credential.create({
      data: {
        id,
        title: data.title,
        type: data.type,
        environment: data.environment,
        username: data.username ?? null,
        targetHostUrl: data.targetHostUrl ?? null,
        notes: data.notes ?? null,
        ...envelope,
        lastRotatedAt: new Date(),
        nextRotationAt: data.nextRotationAt ?? null,
        expiresAt: data.expiresAt ?? null,
        ...(data.links && data.links.length > 0
          ? {
              links: {
                create: data.links.map((l) => ({
                  assetId: l.assetId ?? null,
                  vmId: l.vmId ?? null,
                  applicationId: l.applicationId ?? null,
                })),
              },
            }
          : {}),
      },
      select: SAFE_CREDENTIAL_SELECT,
    });

    await recordAuditLog(
      {
        actor,
        action: "CREDENTIAL_CREATE",
        module: "VAULT",
        entityId: created.id,
        entityLabel: `${created.title} (${created.type})`,
        metadata: { environment: created.environment, type: created.type },
      },
      tx
    );

    return created;
  });
}

export async function updateCredential(
  id: string,
  data: z.infer<typeof credentialUpdateSchema>,
  actor: AuditActorContext
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.credential.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Kredensial");

    const targetType = data.type ?? existing.type;
    let reencryptedFields: Partial<Prisma.CredentialUpdateInput> = {};
    let rotated = false;

    if (data.secretPayload !== undefined) {
      let validatedSecret: Record<string, unknown>;
      try {
        validatedSecret = validateSecretPayload(targetType, data.secretPayload);
      } catch (err) {
        throw new ValidationError(
          err instanceof Error ? err.message : "Format secret tidak valid."
        );
      }
      const envelope = encryptSecret(validatedSecret, {
        entityId: id,
        entityType: targetType,
      });
      reencryptedFields = {
        ...envelope,
        lastRotatedAt: new Date(),
      };
      rotated = true;
    } else if (data.type && data.type !== existing.type) {
      // Jika tipe berubah, AAD berubah -> wajib re-encrypt dengan DEK baru
      const currentSecret = decryptSecret(
        {
          encryptedSecret: existing.encryptedSecret,
          secretIv: existing.secretIv,
          secretAuthTag: existing.secretAuthTag,
          encryptedDek: existing.encryptedDek,
          dekIv: existing.dekIv,
          dekAuthTag: existing.dekAuthTag,
          keyVersion: existing.keyVersion,
        },
        { entityId: id, entityType: existing.type }
      );
      const envelope = encryptSecret(currentSecret, {
        entityId: id,
        entityType: targetType,
      });
      reencryptedFields = envelope;
    }

    if (data.links !== undefined) {
      await tx.credentialLink.deleteMany({ where: { credentialId: id } });
    }

    const updated = await tx.credential.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.environment !== undefined ? { environment: data.environment } : {}),
        ...(data.username !== undefined ? { username: data.username } : {}),
        ...(data.targetHostUrl !== undefined ? { targetHostUrl: data.targetHostUrl } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.nextRotationAt !== undefined ? { nextRotationAt: data.nextRotationAt } : {}),
        ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
        ...reencryptedFields,
        ...(data.links !== undefined
          ? {
              links: {
                create: data.links.map((l) => ({
                  assetId: l.assetId ?? null,
                  vmId: l.vmId ?? null,
                  applicationId: l.applicationId ?? null,
                })),
              },
            }
          : {}),
      },
      select: SAFE_CREDENTIAL_SELECT,
    });

    await recordAuditLog(
      {
        actor,
        action: rotated ? "CREDENTIAL_ROTATE" : "CREDENTIAL_UPDATE",
        module: "VAULT",
        entityId: updated.id,
        entityLabel: `${updated.title} (${updated.type})`,
        metadata: { rotated, environment: updated.environment },
      },
      tx
    );

    return updated;
  });
}

export async function softDeleteCredential(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.credential.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, title: true, type: true },
    });
    if (!existing) throw new NotFoundError("Kredensial");

    await tx.credential.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await recordAuditLog(
      {
        actor,
        action: "CREDENTIAL_DELETE",
        module: "VAULT",
        entityId: id,
        entityLabel: `${existing.title} (${existing.type})`,
      },
      tx
    );
  });
}

/**
 * FAIL-CLOSED REVEAL:
 * 1. Cek rate limit per aktor.
 * 2. Ambil record terenkripsi.
 * 3. WAJIB tulis Immutable AuditLog terlebih dahulu. Jika gagal, throw error & JANGAN dekripsi!
 * 4. Dekripsi Envelope AES-256-GCM dan kembalikan secret sementara.
 */
export async function revealCredentialSecret(
  id: string,
  mode: "reveal" | "copy",
  actor: AuditActorContext
) {
  checkRevealRateLimit(actor.actorId || actor.actorEmail);

  const record = await prisma.credential.findFirst({
    where: { id, deletedAt: null },
  });
  if (!record) throw new NotFoundError("Kredensial");

  // Fail-closed: Audit log WAJIB sukses sebelum dekripsi dijalankan
  await recordAuditLog({
    actor,
    action: mode === "copy" ? "CREDENTIAL_COPY" : "CREDENTIAL_REVEAL",
    module: "VAULT",
    entityId: record.id,
    entityLabel: `${record.title} (${record.type})`,
    metadata: { mode, environment: record.environment },
  });

  const secret = decryptSecret(
    {
      encryptedSecret: record.encryptedSecret,
      secretIv: record.secretIv,
      secretAuthTag: record.secretAuthTag,
      encryptedDek: record.encryptedDek,
      dekIv: record.dekIv,
      dekAuthTag: record.dekAuthTag,
      keyVersion: record.keyVersion,
    },
    { entityId: record.id, entityType: record.type }
  );

  return {
    id: record.id,
    title: record.title,
    type: record.type,
    username: record.username,
    secret,
  };
}
