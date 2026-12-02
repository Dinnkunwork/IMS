import crypto from "node:crypto";
import { ReportType } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  decryptSettingSecret,
  encryptSettingSecret,
  isValidWebhookUrl,
} from "@/lib/notifications/security";
import { isSensitiveReportType } from "@/services/report.service";
import { validateAssetSiteRackConsistency } from "@/services/cmdb.service";
import { ValidationError } from "@/lib/utils";

describe("Security Hardening Invariants", () => {
  it("encrypts and decrypts SystemSetting smtpPass with AES-256-GCM envelope", () => {
    const key = crypto.randomBytes(32);
    const stored = encryptSettingSecret("SmtpSuperSecret!2026", "notifications.smtpPass", {
      version: 1,
      key,
    });
    expect(stored.startsWith("enc:v1:")).toBe(true);
    expect(stored).not.toContain("SmtpSuperSecret!2026");

    const plain = decryptSettingSecret(stored, "notifications.smtpPass", key);
    expect(plain).toBe("SmtpSuperSecret!2026");
  });

  it("rejects tampering or wrong settingKey AAD on encrypted setting secret", () => {
    const key = crypto.randomBytes(32);
    const stored = encryptSettingSecret("secret-1", "notifications.smtpPass", {
      version: 1,
      key,
    });
    expect(() => decryptSettingSecret(stored, "other.key", key)).toThrow();
  });

  it("falls back gracefully for legacy plaintext smtpPass until re-saved", () => {
    expect(decryptSettingSecret("legacy-plain-pass", "notifications.smtpPass")).toBe(
      "legacy-plain-pass"
    );
    expect(decryptSettingSecret("", "notifications.smtpPass")).toBe("");
    expect(decryptSettingSecret(null, "notifications.smtpPass")).toBe("");
  });

  it("validates webhook URL protocol strictly (only http/https or empty)", () => {
    expect(isValidWebhookUrl("")).toBe(true);
    expect(isValidWebhookUrl("https://hooks.slack.com/services/T00/B00/XXX")).toBe(true);
    expect(isValidWebhookUrl("http://10.10.0.5:8080/webhook")).toBe(true);
    expect(isValidWebhookUrl("file:///etc/passwd")).toBe(false);
    expect(isValidWebhookUrl("javascript:alert(1)")).toBe(false);
    expect(isValidWebhookUrl("ftp://internal.local/drop")).toBe(false);
    expect(isValidWebhookUrl("not-a-url")).toBe(false);
  });

  it("classifies sensitive report types accurately", () => {
    expect(isSensitiveReportType(ReportType.FIREWALL_AUDIT)).toBe(true);
    expect(isSensitiveReportType(ReportType.EXPIRY_COMPLIANCE)).toBe(true);
    expect(isSensitiveReportType(ReportType.ASSET_INVENTORY)).toBe(false);
    expect(isSensitiveReportType(ReportType.SERVER_VM_CAPACITY)).toBe(false);
    expect(isSensitiveReportType(ReportType.IPAM_ALLOCATION)).toBe(false);
    expect(isSensitiveReportType(ReportType.RUNBOOK_EXPORT)).toBe(false);
  });

  it("enforces Asset siteId and Rack siteId consistency", () => {
    expect(validateAssetSiteRackConsistency(null, "site-a")).toBe("site-a");
    expect(validateAssetSiteRackConsistency(undefined, "site-a")).toBe("site-a");
    expect(validateAssetSiteRackConsistency("site-a", "site-a")).toBe("site-a");
    expect(() => validateAssetSiteRackConsistency("site-b", "site-a")).toThrow(ValidationError);
  });
});
