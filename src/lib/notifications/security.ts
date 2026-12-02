import {
  decryptSecret,
  encryptSecret,
  type EncryptedEnvelope,
} from "@/lib/crypto/envelope";

const ENVELOPE_PREFIX = "enc:v1:";

/**
 * Mengenkripsi nilai rahasia pada SystemSetting (mis. smtpPass) menggunakan Envelope AES-256-GCM.
 */
export function encryptSettingSecret(
  plaintext: string,
  settingKey: string,
  overrideMasterKey?: { version: number; key: Buffer }
): string {
  if (!plaintext) return "";
  const envelope = encryptSecret(
    { value: plaintext },
    { entityId: settingKey, entityType: "SYSTEM_SETTING" },
    overrideMasterKey
  );
  return `${ENVELOPE_PREFIX}${JSON.stringify(envelope)}`;
}

/**
 * Mendekripsi nilai rahasia SystemSetting.
 * Tetap mendukung nilai plaintext lama (kompatibilitas mundur) hingga disimpan ulang.
 */
export function decryptSettingSecret(
  stored: string | null | undefined,
  settingKey: string,
  overrideMasterKey?: Buffer
): string {
  if (!stored) return "";
  if (!stored.startsWith(ENVELOPE_PREFIX)) {
    return stored;
  }
  const envelope = JSON.parse(stored.slice(ENVELOPE_PREFIX.length)) as EncryptedEnvelope;
  const payload = decryptSecret<{ value: string }>(
    envelope,
    { entityId: settingKey, entityType: "SYSTEM_SETTING" },
    overrideMasterKey
  );
  return payload.value || "";
}

/**
 * Memastikan webhookUrl hanya menggunakan skema http:// atau https:// (atau kosong).
 */
export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
