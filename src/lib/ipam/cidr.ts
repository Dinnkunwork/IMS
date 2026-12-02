import ipaddr from "ipaddr.js";
import { ValidationError } from "@/lib/utils";

export interface ParsedCidrInfo {
  normalizedCidr: string;
  ipVersion: 4 | 6;
  prefixLength: number;
  networkAddress: string;
  broadcastAddress: string;
  networkStart: bigint;
  networkEnd: bigint;
  firstUsable: string;
  lastUsable: string;
  usableHosts: number;
}

const MAX_IPV4 = (1n << 32n) - 1n;
const MAX_IPV6 = (1n << 128n) - 1n;
const MAX_SAFE_USABLE = 2_147_483_647; // PostgreSQL INT4 max

export function ipToBigInt(ip: string): { value: bigint; version: 4 | 6; normalized: string } {
  const trimmed = ip.trim();
  if (!ipaddr.isValid(trimmed)) {
    throw new ValidationError(`Alamat IP tidak valid: "${ip}"`);
  }
  const parsed = ipaddr.parse(trimmed);
  const bytes = parsed.toByteArray();
  let value = 0n;
  for (const b of bytes) {
    value = (value << 8n) | BigInt(b);
  }
  const version = parsed.kind() === "ipv4" ? 4 : 6;
  return { value, version, normalized: parsed.toString() };
}

export function bigIntToIp(value: bigint, version: 4 | 6): string {
  const byteCount = version === 4 ? 4 : 16;
  const maxVal = version === 4 ? MAX_IPV4 : MAX_IPV6;
  if (value < 0n || value > maxVal) {
    throw new ValidationError(`Nilai numerik IP di luar rentang IPv${version}`);
  }
  const bytes: number[] = new Array(byteCount).fill(0);
  let remaining = value;
  for (let i = byteCount - 1; i >= 0; i--) {
    bytes[i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return ipaddr.fromByteArray(bytes).toString();
}

export function parseCidr(cidrInput: string): ParsedCidrInfo {
  const trimmed = cidrInput.trim();
  let parsedAddr: ipaddr.IPv4 | ipaddr.IPv6;
  let prefixLength: number;

  try {
    [parsedAddr, prefixLength] = ipaddr.parseCIDR(trimmed);
  } catch {
    throw new ValidationError(`Format CIDR tidak valid: "${cidrInput}" (contoh valid: 10.10.20.0/24)`);
  }

  const version: 4 | 6 = parsedAddr.kind() === "ipv4" ? 4 : 6;
  const totalBits = version === 4 ? 32 : 128;
  const maxMask = version === 4 ? MAX_IPV4 : MAX_IPV6;

  const { value: ipVal } = ipToBigInt(parsedAddr.toString());
  const hostBits = BigInt(totalBits - prefixLength);
  const hostMask = hostBits === 0n ? 0n : (1n << hostBits) - 1n;
  const netMask = maxMask ^ hostMask;

  const networkStart = ipVal & netMask;
  const networkEnd = networkStart | hostMask;

  const networkAddress = bigIntToIp(networkStart, version);
  const broadcastAddress = bigIntToIp(networkEnd, version);
  const normalizedCidr = `${networkAddress}/${prefixLength}`;

  const totalAddresses = networkEnd - networkStart + 1n;
  let usableCountBig: bigint;
  let firstUsableNum: bigint;
  let lastUsableNum: bigint;

  if (version === 4) {
    if (prefixLength === 32) {
      usableCountBig = 1n;
      firstUsableNum = networkStart;
      lastUsableNum = networkStart;
    } else if (prefixLength === 31) {
      // RFC 3021 point-to-point
      usableCountBig = 2n;
      firstUsableNum = networkStart;
      lastUsableNum = networkEnd;
    } else {
      usableCountBig = totalAddresses - 2n;
      firstUsableNum = networkStart + 1n;
      lastUsableNum = networkEnd - 1n;
    }
  } else {
    usableCountBig = totalAddresses;
    firstUsableNum = networkStart;
    lastUsableNum = networkEnd;
  }

  const usableHosts =
    usableCountBig > BigInt(MAX_SAFE_USABLE) ? MAX_SAFE_USABLE : Number(usableCountBig);

  return {
    normalizedCidr,
    ipVersion: version,
    prefixLength,
    networkAddress,
    broadcastAddress,
    networkStart,
    networkEnd,
    firstUsable: bigIntToIp(firstUsableNum, version),
    lastUsable: bigIntToIp(lastUsableNum, version),
    usableHosts,
  };
}

export function isIpInCidr(ip: string, cidr: string): boolean {
  const parsedIp = ipToBigInt(ip);
  const parsedCidr = parseCidr(cidr);
  if (parsedIp.version !== parsedCidr.ipVersion) return false;
  return parsedIp.value >= parsedCidr.networkStart && parsedIp.value <= parsedCidr.networkEnd;
}

export function doCidrsOverlap(cidrA: string, cidrB: string): boolean {
  const a = parseCidr(cidrA);
  const b = parseCidr(cidrB);
  if (a.ipVersion !== b.ipVersion) return false;
  return a.networkStart <= b.networkEnd && b.networkStart <= a.networkEnd;
}

export interface RackSlotOccupant {
  id: string;
  name: string;
  uStart: number | null;
  uHeight: number | null;
}

/**
 * Memvalidasi penempatan perangkat di dalam Rack (batas 1..totalUnits dan deteksi tabrakan slot U).
 */
export function validateRackPlacement(params: {
  uStart: number;
  uHeight: number;
  totalUnits: number;
  existingAssets: RackSlotOccupant[];
  ignoreAssetId?: string;
}): { valid: true } | { valid: false; reason: string; conflictAsset?: RackSlotOccupant } {
  const { uStart, uHeight, totalUnits, existingAssets, ignoreAssetId } = params;

  if (!Number.isInteger(uStart) || uStart < 1) {
    return { valid: false, reason: "Posisi U awal harus >= 1." };
  }
  if (!Number.isInteger(uHeight) || uHeight < 1) {
    return { valid: false, reason: "Tinggi perangkat (U) harus >= 1." };
  }

  const uEnd = uStart + uHeight - 1;
  if (uEnd > totalUnits) {
    return {
      valid: false,
      reason: `Perangkat menempati U${uStart}–U${uEnd}, melebihi kapasitas rack (${totalUnits}U).`,
    };
  }

  for (const occupant of existingAssets) {
    if (ignoreAssetId && occupant.id === ignoreAssetId) continue;
    if (occupant.uStart == null || occupant.uHeight == null) continue;
    const occStart = occupant.uStart;
    const occEnd = occupant.uStart + occupant.uHeight - 1;
    if (uStart <= occEnd && occStart <= uEnd) {
      return {
        valid: false,
        reason: `Slot U${uStart}–U${uEnd} bertabrakan dengan "${occupant.name}" (U${occStart}–U${occEnd}).`,
        conflictAsset: occupant,
      };
    }
  }

  return { valid: true };
}
