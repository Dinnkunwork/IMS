import type { Prisma, PrismaClient, UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|privatekey|passphrase|encryptedsecret|encrypteddek|totp|backupcodes|authorization|cookie|apikey|psk|community)/i;

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 8 || value == null) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = "[REDACTED]";
      } else {
        result[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return result;
  }
  return value;
}

export interface AuditActorContext {
  actorId?: string | null;
  actorEmail: string;
  actorRole: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface RecordAuditParams {
  actor: AuditActorContext;
  action: string;
  module:
    | "AUTH"
    | "SITE"
    | "RACK"
    | "ASSET"
    | "LICENSE"
    | "VM"
    | "APPLICATION"
    | "IPAM"
    | "FIREWALL"
    | "VAULT"
    | "RUNBOOK"
    | "REPORT"
    | "USER"
    | "SETTINGS";
  entityId?: string | null;
  entityLabel?: string | null;
  metadata?: Record<string, unknown>;
}

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Mencatat Immutable Audit Log dengan redaksi otomatis field sensitif.
 * Menerima tx opsional agar bisa dijalankan atomik di dalam prisma.$transaction.
 */
export async function recordAuditLog(params: RecordAuditParams, db: DbClient = prisma) {
  const sanitizedMeta = params.metadata
    ? (redactSensitiveData(params.metadata) as Prisma.InputJsonValue)
    : undefined;

  return db.auditLog.create({
    data: {
      actorId: params.actor.actorId ?? null,
      actorEmail: params.actor.actorEmail,
      actorRole: params.actor.actorRole,
      action: params.action,
      module: params.module,
      entityId: params.entityId ?? null,
      entityLabel: params.entityLabel ?? null,
      ipAddress: params.actor.ipAddress ?? null,
      userAgent: params.actor.userAgent ?? null,
      metadata: sanitizedMeta,
    },
  });
}
