import {
  CredentialType,
  EnvironmentType,
  RunbookCategory,
  RunbookStatus,
} from "@prisma/client";
import { z } from "zod";

const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const optionalDate = z
  .union([z.string(), z.date(), z.null()])
  .optional()
  .transform((v) => {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  });

// ============================================================
// CREDENTIAL VAULT SCHEMAS
// ============================================================

export const secretPayloadByTypeSchemas = {
  [CredentialType.USERNAME_PASSWORD]: z.object({
    password: z.string().min(1, "Password wajib diisi"),
    secondaryPin: z.string().optional(),
  }),
  [CredentialType.SSH_KEY]: z.object({
    privateKey: z.string().min(10, "SSH Private Key wajib diisi"),
    publicKey: z.string().optional(),
    passphrase: z.string().optional(),
  }),
  [CredentialType.API_TOKEN]: z.object({
    token: z.string().min(1, "API Token wajib diisi"),
    secretKey: z.string().optional(),
    headerName: z.string().optional(),
  }),
  [CredentialType.SNMP]: z.object({
    version: z.enum(["v2c", "v3"]).default("v2c"),
    community: z.string().optional(),
    authProtocol: z.string().optional(),
    authPassword: z.string().optional(),
    privProtocol: z.string().optional(),
    privPassword: z.string().optional(),
  }),
  [CredentialType.SSL_CERTIFICATE]: z.object({
    certificatePem: z.string().min(10, "Certificate PEM wajib diisi"),
    privateKeyPem: z.string().optional(),
    caChainPem: z.string().optional(),
  }),
  [CredentialType.DATABASE_DSN]: z.object({
    connectionString: z.string().min(5, "Connection String / DSN wajib diisi"),
    password: z.string().optional(),
  }),
  [CredentialType.OTHER]: z.object({
    secretText: z.string().min(1, "Nilai secret wajib diisi"),
  }),
} as const;

export function validateSecretPayload(
  type: CredentialType,
  payload: unknown
): Record<string, unknown> {
  const schema = secretPayloadByTypeSchemas[type];
  return schema.parse(payload) as Record<string, unknown>;
}

export const entityLinkSchema = z
  .object({
    assetId: optionalString,
    vmId: optionalString,
    applicationId: optionalString,
  })
  .refine(
    (v) =>
      [v.assetId, v.vmId, v.applicationId].filter(Boolean).length === 1,
    { message: "Setiap relasi harus menunjuk tepat satu target (Asset, VM, atau Aplikasi)." }
  );

export const credentialCreateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  type: z.nativeEnum(CredentialType).default(CredentialType.USERNAME_PASSWORD),
  environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  username: optionalString,
  targetHostUrl: optionalString,
  notes: optionalString,
  nextRotationAt: optionalDate,
  expiresAt: optionalDate,
  secretPayload: z.record(z.unknown()),
  links: z.array(entityLinkSchema).optional(),
});

export const credentialUpdateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  type: z.nativeEnum(CredentialType).optional(),
  environment: z.nativeEnum(EnvironmentType).optional(),
  username: optionalString,
  targetHostUrl: optionalString,
  notes: optionalString,
  nextRotationAt: optionalDate,
  expiresAt: optionalDate,
  secretPayload: z.record(z.unknown()).optional(),
  links: z.array(entityLinkSchema).optional(),
});

export const credentialRevealSchema = z.object({
  mode: z.enum(["reveal", "copy"]).default("reveal"),
});

// ============================================================
// RUNBOOK & KNOWLEDGE BASE SCHEMAS
// ============================================================

export const runbookCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  category: z.nativeEnum(RunbookCategory).default(RunbookCategory.MAINTENANCE_SOP),
  status: z.nativeEnum(RunbookStatus).default(RunbookStatus.DRAFT),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  contentMarkdown: z.string().min(1, "Konten Markdown tidak boleh kosong"),
  isTemplate: z.boolean().optional().default(false),
  nextReviewAt: optionalDate,
  changeSummary: optionalString,
  links: z.array(entityLinkSchema).optional(),
});

export const runbookUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  category: z.nativeEnum(RunbookCategory).optional(),
  status: z.nativeEnum(RunbookStatus).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  contentMarkdown: z.string().min(1).optional(),
  isTemplate: z.boolean().optional(),
  nextReviewAt: optionalDate,
  changeSummary: optionalString,
  links: z.array(entityLinkSchema).optional(),
});

export const runbookRestoreSchema = z.object({
  version: z.coerce.number().int().min(1),
  changeSummary: optionalString,
});
