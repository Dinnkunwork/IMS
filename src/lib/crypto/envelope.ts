import crypto from "node:crypto";
import fs from "node:fs";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;

export interface EncryptedEnvelope {
  encryptedSecret: string;
  secretIv: string;
  secretAuthTag: string;
  encryptedDek: string;
  dekIv: string;
  dekAuthTag: string;
  keyVersion: number;
}

export interface EnvelopeContext {
  entityId: string;
  entityType: string;
}

function parseKeyMaterial(raw: string, label: string): Buffer {
  const trimmed = raw.trim();
  let buf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    buf = Buffer.from(trimmed, "hex");
  } else {
    buf = Buffer.from(trimmed, "base64");
  }
  if (buf.length !== KEY_BYTES) {
    throw new Error(
      `Invalid ${label}: expected 32-byte key (64 hex chars or 44-char base64), got ${buf.length} bytes.`
    );
  }
  return buf;
}

export function getActiveKeyVersion(): number {
  const v = Number.parseInt(process.env.IMS_MASTER_KEY_VERSION || "1", 10);
  if (!Number.isInteger(v) || v < 1) {
    throw new Error("Invalid IMS_MASTER_KEY_VERSION: must be positive integer.");
  }
  return v;
}

/**
 * Memuat KEK (Master Key) sesuai versi yang diminta.
 * Prioritas:
 * 1. IMS_MASTER_KEY_V{version}_FILE atau IMS_MASTER_KEY_FILE (untuk versi aktif)
 * 2. IMS_MASTER_KEY_V{version} atau IMS_MASTER_KEY (untuk versi aktif)
 */
export function loadMasterKey(version?: number): { version: number; key: Buffer } {
  const activeVersion = getActiveKeyVersion();
  const targetVersion = version ?? activeVersion;

  const versionedFile = process.env[`IMS_MASTER_KEY_V${targetVersion}_FILE`];
  if (versionedFile) {
    const content = fs.readFileSync(versionedFile, "utf8");
    return {
      version: targetVersion,
      key: parseKeyMaterial(content, `IMS_MASTER_KEY_V${targetVersion}_FILE`),
    };
  }

  const versionedEnv = process.env[`IMS_MASTER_KEY_V${targetVersion}`];
  if (versionedEnv) {
    return {
      version: targetVersion,
      key: parseKeyMaterial(versionedEnv, `IMS_MASTER_KEY_V${targetVersion}`),
    };
  }

  if (targetVersion === activeVersion) {
    if (process.env.IMS_MASTER_KEY_FILE) {
      const content = fs.readFileSync(process.env.IMS_MASTER_KEY_FILE, "utf8");
      return {
        version: targetVersion,
        key: parseKeyMaterial(content, "IMS_MASTER_KEY_FILE"),
      };
    }
    if (process.env.IMS_MASTER_KEY) {
      return {
        version: targetVersion,
        key: parseKeyMaterial(process.env.IMS_MASTER_KEY, "IMS_MASTER_KEY"),
      };
    }
  }

  throw new Error(`Master key (KEK) untuk keyVersion=${targetVersion} tidak ditemukan.`);
}

function buildPayloadAad(ctx: EnvelopeContext): Buffer {
  return Buffer.from(`${ctx.entityId}:${ctx.entityType}`, "utf8");
}

function buildDekAad(entityId: string, keyVersion: number): Buffer {
  return Buffer.from(`${entityId}:dek:v${keyVersion}`, "utf8");
}

/**
 * Mengenkripsi objek secret dengan Envelope Encryption (AES-256-GCM).
 * Menghasilkan DEK acak unik per pemanggilan dan membersihkan buffer sensitif di finally.
 */
export function encryptSecret<T extends Record<string, unknown>>(
  secretPayload: T,
  ctx: EnvelopeContext,
  overrideMasterKey?: { version: number; key: Buffer }
): EncryptedEnvelope {
  const { version: keyVersion, key: kek } = overrideMasterKey ?? loadMasterKey();
  const dek = crypto.randomBytes(KEY_BYTES);
  const plaintextBuf = Buffer.from(JSON.stringify(secretPayload), "utf8");

  try {
    // 1. Encrypt payload with DEK
    const secretIv = crypto.randomBytes(IV_BYTES);
    const payloadCipher = crypto.createCipheriv(ALGORITHM, dek, secretIv);
    payloadCipher.setAAD(buildPayloadAad(ctx));
    const encryptedSecretBuf = Buffer.concat([
      payloadCipher.update(plaintextBuf),
      payloadCipher.final(),
    ]);
    const secretAuthTag = payloadCipher.getAuthTag();

    // 2. Wrap DEK with KEK
    const dekIv = crypto.randomBytes(IV_BYTES);
    const dekCipher = crypto.createCipheriv(ALGORITHM, kek, dekIv);
    dekCipher.setAAD(buildDekAad(ctx.entityId, keyVersion));
    const encryptedDekBuf = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const dekAuthTag = dekCipher.getAuthTag();

    return {
      encryptedSecret: encryptedSecretBuf.toString("base64"),
      secretIv: secretIv.toString("base64"),
      secretAuthTag: secretAuthTag.toString("base64"),
      encryptedDek: encryptedDekBuf.toString("base64"),
      dekIv: dekIv.toString("base64"),
      dekAuthTag: dekAuthTag.toString("base64"),
      keyVersion,
    };
  } finally {
    dek.fill(0);
    plaintextBuf.fill(0);
    if (!overrideMasterKey) {
      kek.fill(0);
    }
  }
}

/**
 * Mendekripsi Envelope AES-256-GCM dengan verifikasi AAD ketat.
 */
export function decryptSecret<T extends Record<string, unknown> = Record<string, unknown>>(
  envelope: EncryptedEnvelope,
  ctx: EnvelopeContext,
  overrideMasterKey?: Buffer
): T {
  const kek = overrideMasterKey ?? loadMasterKey(envelope.keyVersion).key;
  let dek: Buffer | null = null;
  let plaintextBuf: Buffer | null = null;

  try {
    // 1. Unwrap DEK
    const dekDecipher = crypto.createDecipheriv(
      ALGORITHM,
      kek,
      Buffer.from(envelope.dekIv, "base64")
    );
    dekDecipher.setAAD(buildDekAad(ctx.entityId, envelope.keyVersion));
    dekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTag, "base64"));
    dek = Buffer.concat([
      dekDecipher.update(Buffer.from(envelope.encryptedDek, "base64")),
      dekDecipher.final(),
    ]);

    // 2. Decrypt payload
    const payloadDecipher = crypto.createDecipheriv(
      ALGORITHM,
      dek,
      Buffer.from(envelope.secretIv, "base64")
    );
    payloadDecipher.setAAD(buildPayloadAad(ctx));
    payloadDecipher.setAuthTag(Buffer.from(envelope.secretAuthTag, "base64"));
    plaintextBuf = Buffer.concat([
      payloadDecipher.update(Buffer.from(envelope.encryptedSecret, "base64")),
      payloadDecipher.final(),
    ]);

    return JSON.parse(plaintextBuf.toString("utf8")) as T;
  } finally {
    dek?.fill(0);
    plaintextBuf?.fill(0);
    if (!overrideMasterKey) {
      kek.fill(0);
    }
  }
}

/**
 * Zero-downtime Key Rotation: membuka DEK dengan KEK lama dan membungkus ulang dengan KEK baru
 * tanpa mengubah ciphertext secret.
 */
export function rewrapEnvelopeDek(
  envelope: EncryptedEnvelope,
  entityId: string,
  targetVersion: number,
  overrideKeys?: { oldKey: Buffer; newKey: Buffer }
): EncryptedEnvelope {
  const oldKey = overrideKeys?.oldKey ?? loadMasterKey(envelope.keyVersion).key;
  const newKey = overrideKeys?.newKey ?? loadMasterKey(targetVersion).key;
  let dek: Buffer | null = null;

  try {
    const dekDecipher = crypto.createDecipheriv(
      ALGORITHM,
      oldKey,
      Buffer.from(envelope.dekIv, "base64")
    );
    dekDecipher.setAAD(buildDekAad(entityId, envelope.keyVersion));
    dekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTag, "base64"));
    dek = Buffer.concat([
      dekDecipher.update(Buffer.from(envelope.encryptedDek, "base64")),
      dekDecipher.final(),
    ]);

    const newDekIv = crypto.randomBytes(IV_BYTES);
    const dekCipher = crypto.createCipheriv(ALGORITHM, newKey, newDekIv);
    dekCipher.setAAD(buildDekAad(entityId, targetVersion));
    const newEncryptedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const newDekAuthTag = dekCipher.getAuthTag();

    return {
      ...envelope,
      encryptedDek: newEncryptedDek.toString("base64"),
      dekIv: newDekIv.toString("base64"),
      dekAuthTag: newDekAuthTag.toString("base64"),
      keyVersion: targetVersion,
    };
  } finally {
    dek?.fill(0);
    if (!overrideKeys) {
      oldKey.fill(0);
      newKey.fill(0);
    }
  }
}
