import { describe, expect, it } from "vitest";
import { AssetCategory } from "@prisma/client";
import { encodeCode128B, renderCode128Svg } from "@/lib/assets/code128";
import {
  formatAssetTag,
  isComponentCategory,
  sanitizeTagPrefix,
} from "@/lib/assets/tags";
import {
  checkScanRateLimit,
  clearScanFailures,
  hashLabelPassword,
  recordScanFailure,
  verifyLabelPasswordHash,
} from "@/lib/assets/label-auth";

describe("Code 128B Barcode Encoder", () => {
  it("encodes valid ASCII asset tags into bar/space width modules", () => {
    const widths = encodeCode128B("PPU-SRV-2026-0001");
    expect(widths.length).toBeGreaterThan(20);
    expect(widths.every((w) => w >= 1 && w <= 4)).toBe(true);
    // Start B begins with widths [2, 1, 1, 2, 1, 4] and Stop ends with [2, 3, 3, 1, 1, 1, 2]
    expect(widths.slice(0, 6)).toEqual([2, 1, 1, 2, 1, 4]);
    expect(widths.slice(-7)).toEqual([2, 3, 3, 1, 1, 1, 2]);
  });

  it("renders a clean SVG string containing bar rects", () => {
    const svg = renderCode128Svg("PPU-RAM-2026-0042", { height: 40, barWidth: 1.5 });
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
    expect(svg).toContain("<rect");
    expect(svg).toContain("PPU-RAM-2026-0042");
  });

  it("throws on empty input", () => {
    expect(() => encodeCode128B("")).toThrow();
  });
});

describe("Asset Tag Prefix & Category Helpers", () => {
  it("sanitizes custom prefixes cleanly", () => {
    expect(sanitizeTagPrefix(" ppu-infra ")).toBe("PPUINFRA");
    expect(sanitizeTagPrefix("pt. contoh/01")).toBe("PTCONTOH01");
    expect(sanitizeTagPrefix("   ")).toBe("AST");
  });

  it("formats asset tags with zero-padded sequence and category short code", () => {
    expect(formatAssetTag("PPU", AssetCategory.PHYSICAL_SERVER, 2026, 1)).toBe(
      "PPU-SRV-2026-0001"
    );
    expect(formatAssetTag("INFRA", AssetCategory.COMPONENT_RAM, 2026, 42)).toBe(
      "INFRA-RAM-2026-0042"
    );
    expect(formatAssetTag("PPU", AssetCategory.COMPONENT_STORAGE, 2026, 125)).toBe(
      "PPU-SSD-2026-0125"
    );
  });

  it("distinguishes hardware components from physical devices", () => {
    expect(isComponentCategory(AssetCategory.COMPONENT_RAM)).toBe(true);
    expect(isComponentCategory(AssetCategory.COMPONENT_STORAGE)).toBe(true);
    expect(isComponentCategory(AssetCategory.COMPONENT_PSU)).toBe(true);
    expect(isComponentCategory(AssetCategory.PHYSICAL_SERVER)).toBe(false);
    expect(isComponentCategory(AssetCategory.SWITCH)).toBe(false);
  });
});

describe("Label Access Password & Scan Rate Limiter", () => {
  it("hashes and verifies label passwords with Argon2id", async () => {
    const hash = await hashLabelPassword("LabelSecret#2026");
    expect(hash).not.toContain("LabelSecret#2026");
    expect(await verifyLabelPasswordHash(hash, "LabelSecret#2026")).toBe(true);
    expect(await verifyLabelPasswordHash(hash, "WrongPassword")).toBe(false);
  });

  it("rate-limits after 5 failed scan attempts and resets on clear", () => {
    const testIp = "198.51.100.77";
    clearScanFailures(testIp);

    for (let i = 0; i < 4; i++) {
      recordScanFailure(testIp);
      expect(checkScanRateLimit(testIp).allowed).toBe(true);
    }

    recordScanFailure(testIp);
    const blocked = checkScanRateLimit(testIp);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    clearScanFailures(testIp);
    expect(checkScanRateLimit(testIp).allowed).toBe(true);
  });
});
