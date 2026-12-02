import crypto from "node:crypto";
import { RunbookCategory, RunbookStatus, type Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { slugifyTitle } from "@/lib/runbooks/diff";
import { storageService } from "@/lib/storage/minio";
import { NotFoundError, ValidationError } from "@/lib/utils";
import type {
  runbookCreateSchema,
  runbookUpdateSchema,
} from "@/types/vault-runbook.schemas";

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_ATTACHMENT_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "attachment.bin";
}

export async function listRunbooks(filters: {
  search?: string;
  category?: RunbookCategory;
  status?: RunbookStatus;
  includeUnpublished: boolean;
  templatesOnly?: boolean;
}) {
  const where: Prisma.RunbookWhereInput = {
    deletedAt: null,
    ...(filters.includeUnpublished
      ? filters.status
        ? { status: filters.status }
        : {}
      : { status: RunbookStatus.PUBLISHED }),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.templatesOnly !== undefined ? { isTemplate: filters.templatesOnly } : {}),
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: "insensitive" } },
            { slug: { contains: filters.search, mode: "insensitive" } },
            { tags: { has: filters.search.toLowerCase() } },
          ],
        }
      : {}),
  };

  return prisma.runbook.findMany({
    where,
    select: {
      id: true,
      slug: true,
      title: true,
      category: true,
      status: true,
      tags: true,
      currentVersion: true,
      isTemplate: true,
      lastReviewedAt: true,
      nextReviewAt: true,
      createdAt: true,
      updatedAt: true,
      links: {
        include: {
          asset: { select: { id: true, assetTag: true, name: true } },
          vm: { select: { id: true, name: true } },
          application: { select: { id: true, code: true, name: true } },
        },
      },
      _count: { select: { revisions: true, attachments: true } },
    },
    orderBy: [{ isTemplate: "asc" }, { updatedAt: "desc" }],
    take: 200,
  });
}

export async function getRunbookById(
  id: string,
  options: { includeUnpublished: boolean; canReadVaultMeta: boolean }
) {
  const runbook = await prisma.runbook.findFirst({
    where: {
      id,
      deletedAt: null,
      ...(options.includeUnpublished ? {} : { status: RunbookStatus.PUBLISHED }),
    },
    include: {
      revisions: {
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
        orderBy: { version: "desc" },
        take: 30,
      },
      attachments: {
        orderBy: { createdAt: "desc" },
      },
      links: {
        include: {
          asset: { select: { id: true, assetTag: true, name: true, category: true } },
          vm: { select: { id: true, name: true, hostname: true } },
          application: { select: { id: true, code: true, name: true, criticality: true } },
        },
      },
    },
  });

  if (!runbook) throw new NotFoundError("Runbook");

  // Kumpulkan kartu referensi kredensial terkait (metadata saja, patuh RBAC Vault)
  let relatedCredentials: Array<{
    id: string;
    title: string;
    type: string;
    environment: string;
    username: string | null;
    targetHostUrl: string | null;
  }> = [];

  if (options.canReadVaultMeta && runbook.links.length > 0) {
    const assetIds = runbook.links.map((l) => l.assetId).filter((v): v is string => Boolean(v));
    const vmIds = runbook.links.map((l) => l.vmId).filter((v): v is string => Boolean(v));
    const appIds = runbook.links
      .map((l) => l.applicationId)
      .filter((v): v is string => Boolean(v));

    if (assetIds.length > 0 || vmIds.length > 0 || appIds.length > 0) {
      relatedCredentials = await prisma.credential.findMany({
        where: {
          deletedAt: null,
          links: {
            some: {
              OR: [
                ...(assetIds.length > 0 ? [{ assetId: { in: assetIds } }] : []),
                ...(vmIds.length > 0 ? [{ vmId: { in: vmIds } }] : []),
                ...(appIds.length > 0 ? [{ applicationId: { in: appIds } }] : []),
              ],
            },
          },
        },
        select: {
          id: true,
          title: true,
          type: true,
          environment: true,
          username: true,
          targetHostUrl: true,
        },
        take: 25,
      });
    }
  }

  return { ...runbook, relatedCredentials };
}

export async function createRunbook(
  data: z.infer<typeof runbookCreateSchema>,
  actor: AuditActorContext
) {
  if (!actor.actorId) {
    throw new ValidationError("Actor user ID diperlukan untuk mencatat revisi runbook.");
  }
  const authorId = actor.actorId;
  const baseSlug = slugifyTitle(data.title);
  const uniqueSuffix = crypto.randomBytes(3).toString("hex");
  const slug = `${baseSlug}-${uniqueSuffix}`;

  return prisma.$transaction(async (tx) => {
    const created = await tx.runbook.create({
      data: {
        slug,
        title: data.title,
        category: data.category,
        status: data.status,
        tags: (data.tags || []).map((t) => t.toLowerCase()),
        contentMarkdown: data.contentMarkdown,
        currentVersion: 1,
        isTemplate: data.isTemplate ?? false,
        lastReviewedAt: data.status === RunbookStatus.PUBLISHED ? new Date() : null,
        nextReviewAt: data.nextReviewAt ?? null,
        revisions: {
          create: {
            version: 1,
            title: data.title,
            contentMarkdown: data.contentMarkdown,
            changeSummary: data.changeSummary || "Versi awal runbook",
            authorId,
          },
        },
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
      include: {
        links: true,
        _count: { select: { revisions: true, attachments: true } },
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "RUNBOOK_CREATE",
        module: "RUNBOOK",
        entityId: created.id,
        entityLabel: created.title,
        metadata: { category: created.category, status: created.status },
      },
      tx
    );

    return created;
  });
}

export async function updateRunbook(
  id: string,
  data: z.infer<typeof runbookUpdateSchema>,
  actor: AuditActorContext
) {
  if (!actor.actorId) {
    throw new ValidationError("Actor user ID diperlukan untuk mencatat revisi runbook.");
  }
  const authorId = actor.actorId;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.runbook.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundError("Runbook");

    const contentChanged =
      (data.contentMarkdown !== undefined && data.contentMarkdown !== existing.contentMarkdown) ||
      (data.title !== undefined && data.title !== existing.title);

    const nextVersion = contentChanged ? existing.currentVersion + 1 : existing.currentVersion;
    const nextTitle = data.title ?? existing.title;
    const nextContent = data.contentMarkdown ?? existing.contentMarkdown;

    if (data.links !== undefined) {
      await tx.runbookLink.deleteMany({ where: { runbookId: id } });
    }

    const updated = await tx.runbook.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.tags !== undefined ? { tags: data.tags.map((t) => t.toLowerCase()) } : {}),
        ...(data.contentMarkdown !== undefined ? { contentMarkdown: data.contentMarkdown } : {}),
        ...(data.isTemplate !== undefined ? { isTemplate: data.isTemplate } : {}),
        ...(data.nextReviewAt !== undefined ? { nextReviewAt: data.nextReviewAt } : {}),
        ...(data.status === RunbookStatus.PUBLISHED ? { lastReviewedAt: new Date() } : {}),
        currentVersion: nextVersion,
        ...(contentChanged
          ? {
              revisions: {
                create: {
                  version: nextVersion,
                  title: nextTitle,
                  contentMarkdown: nextContent,
                  changeSummary: data.changeSummary || `Pembaruan versi v${nextVersion}`,
                  authorId,
                },
              },
            }
          : {}),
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
    });

    await recordAuditLog(
      {
        actor,
        action: "RUNBOOK_UPDATE",
        module: "RUNBOOK",
        entityId: updated.id,
        entityLabel: updated.title,
        metadata: { version: updated.currentVersion, status: updated.status },
      },
      tx
    );

    return updated;
  });
}

export async function restoreRunbookRevision(
  runbookId: string,
  targetVersion: number,
  changeSummary: string | null | undefined,
  actor: AuditActorContext
) {
  if (!actor.actorId) {
    throw new ValidationError("Actor user ID diperlukan untuk restore revisi.");
  }
  const authorId = actor.actorId;

  return prisma.$transaction(async (tx) => {
    const runbook = await tx.runbook.findFirst({ where: { id: runbookId, deletedAt: null } });
    if (!runbook) throw new NotFoundError("Runbook");

    const revision = await tx.runbookRevision.findUnique({
      where: { runbookId_version: { runbookId, version: targetVersion } },
    });
    if (!revision) {
      throw new NotFoundError(`Revisi v${targetVersion}`);
    }

    const nextVersion = runbook.currentVersion + 1;
    const restored = await tx.runbook.update({
      where: { id: runbookId },
      data: {
        title: revision.title,
        contentMarkdown: revision.contentMarkdown,
        currentVersion: nextVersion,
        revisions: {
          create: {
            version: nextVersion,
            title: revision.title,
            contentMarkdown: revision.contentMarkdown,
            changeSummary: changeSummary || `Restore dari versi v${targetVersion}`,
            authorId,
          },
        },
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "RUNBOOK_RESTORE",
        module: "RUNBOOK",
        entityId: restored.id,
        entityLabel: restored.title,
        metadata: { restoredFromVersion: targetVersion, newVersion: nextVersion },
      },
      tx
    );

    return restored;
  });
}

export async function softDeleteRunbook(id: string, actor: AuditActorContext) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.runbook.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!existing) throw new NotFoundError("Runbook");

    await tx.runbook.update({
      where: { id },
      data: { deletedAt: new Date(), status: RunbookStatus.ARCHIVED },
    });

    await recordAuditLog(
      {
        actor,
        action: "RUNBOOK_DELETE",
        module: "RUNBOOK",
        entityId: id,
        entityLabel: existing.title,
      },
      tx
    );
  });
}

export async function uploadRunbookAttachment(params: {
  runbookId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  isInlineImage: boolean;
  actor: AuditActorContext;
}) {
  if (params.buffer.length === 0 || params.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError("Ukuran file lampiran harus antara 1 byte hingga 15 MB.");
  }
  if (!ALLOWED_ATTACHMENT_MIMES.has(params.mimeType)) {
    throw new ValidationError(`Tipe file "${params.mimeType}" tidak diizinkan untuk lampiran runbook.`);
  }

  const runbook = await prisma.runbook.findFirst({
    where: { id: params.runbookId, deletedAt: null },
    select: { id: true, title: true },
  });
  if (!runbook) throw new NotFoundError("Runbook");

  const safeName = sanitizeFileName(params.fileName);
  const objectKey = `runbooks/${runbook.id}/${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${safeName}`;

  const stored = await storageService.putObject({
    category: "attachments",
    objectKey,
    body: params.buffer,
    contentType: params.mimeType,
  });

  return prisma.$transaction(async (tx) => {
    const attachment = await tx.runbookAttachment.create({
      data: {
        runbookId: runbook.id,
        fileName: safeName,
        mimeType: params.mimeType,
        fileSizeBytes: stored.sizeBytes,
        objectKey: stored.objectKey,
        isInlineImage: params.isInlineImage,
      },
    });

    await recordAuditLog(
      {
        actor: params.actor,
        action: "RUNBOOK_ATTACHMENT_UPLOAD",
        module: "RUNBOOK",
        entityId: attachment.id,
        entityLabel: `${runbook.title} — ${safeName}`,
        metadata: { mimeType: params.mimeType, sizeBytes: stored.sizeBytes },
      },
      tx
    );

    return attachment;
  });
}

export async function getRunbookAttachmentFile(
  attachmentId: string,
  includeUnpublished: boolean
) {
  const att = await prisma.runbookAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      runbook: { select: { status: true, deletedAt: true } },
    },
  });
  if (!att || att.runbook.deletedAt) throw new NotFoundError("Lampiran");
  if (!includeUnpublished && att.runbook.status !== RunbookStatus.PUBLISHED) {
    throw new NotFoundError("Lampiran");
  }

  const buffer = await storageService.getObjectBuffer("attachments", att.objectKey);
  return { attachment: att, buffer };
}

export async function deleteRunbookAttachment(
  attachmentId: string,
  actor: AuditActorContext
) {
  const att = await prisma.runbookAttachment.findUnique({ where: { id: attachmentId } });
  if (!att) throw new NotFoundError("Lampiran");

  try {
    await storageService.deleteObject("attachments", att.objectKey);
  } catch {
    // Tetap hapus metadata DB jika objek sudah tidak ada di MinIO
  }

  return prisma.$transaction(async (tx) => {
    await tx.runbookAttachment.delete({ where: { id: attachmentId } });
    await recordAuditLog(
      {
        actor,
        action: "RUNBOOK_ATTACHMENT_DELETE",
        module: "RUNBOOK",
        entityId: attachmentId,
        entityLabel: att.fileName,
      },
      tx
    );
  });
}
