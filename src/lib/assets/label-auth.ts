import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { prisma } from "@/lib/db";
import { sanitizeTagPrefix } from "@/lib/assets/tags";

export interface AssetLabelSettings {
  assetTagPrefix: string;
  globalLabelPasswordHash?: string | null;
  requirePasswordByDefault: boolean;
}

export const DEFAULT_ASSET_LABEL_SETTINGS: AssetLabelSettings = {
  assetTagPrefix: "AST",
  globalLabelPasswordHash: null,
  requirePasswordByDefault: true,
};

export async function hashLabelPassword(password: string): Promise<string> {
  return argon2Hash(password, {
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyLabelPasswordHash(
  hash: string,
  candidate: string
): Promise<boolean> {
  try {
    return await argon2Verify(hash, candidate);
  } catch {
    return false;
  }
}

export async function getAssetLabelSettings(): Promise<AssetLabelSettings> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "asset_label_settings" },
  });
  if (!row || typeof row.value !== "object" || !row.value) {
    return DEFAULT_ASSET_LABEL_SETTINGS;
  }
  const val = row.value as Partial<AssetLabelSettings>;
  return {
    assetTagPrefix: sanitizeTagPrefix(val.assetTagPrefix),
    globalLabelPasswordHash: val.globalLabelPasswordHash ?? null,
    requirePasswordByDefault: val.requirePasswordByDefault ?? true,
  };
}

// Sliding-window rate limit anti brute-force pada endpoint /api/v1/scan/verify (5 gagal / 15 menit per IP)
const SCAN_WINDOW_MS = 15 * 60 * 1000;
const SCAN_MAX_ATTEMPTS = 5;
const failedScanAttempts = new Map<string, number[]>();

export function checkScanRateLimit(ipKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const timestamps = (failedScanAttempts.get(ipKey) || []).filter(
    (t) => now - t < SCAN_WINDOW_MS
  );
  if (timestamps.length >= SCAN_MAX_ATTEMPTS) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((SCAN_WINDOW_MS - (now - oldest)) / 1000));
    failedScanAttempts.set(ipKey, timestamps);
    return { allowed: false, retryAfterSec };
  }
  failedScanAttempts.set(ipKey, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export function recordScanFailure(ipKey: string): void {
  const now = Date.now();
  const timestamps = (failedScanAttempts.get(ipKey) || []).filter(
    (t) => now - t < SCAN_WINDOW_MS
  );
  timestamps.push(now);
  failedScanAttempts.set(ipKey, timestamps);
}

export function clearScanFailures(ipKey: string): void {
  failedScanAttempts.delete(ipKey);
}
