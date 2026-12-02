import { CredentialType } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { computeLineDiff, slugifyTitle } from "@/lib/runbooks/diff";
import { DEFAULT_RUNBOOK_TEMPLATES } from "@/lib/runbooks/templates";
import {
  checkRevealRateLimit,
  resetRevealRateLimitForTest,
} from "@/services/vault.service";
import {
  entityLinkSchema,
  validateSecretPayload,
} from "@/types/vault-runbook.schemas";

describe("Credential Vault Validation & Rate Limiting", () => {
  beforeEach(() => {
    resetRevealRateLimitForTest();
  });

  it("validates secret payloads per CredentialType", () => {
    expect(
      validateSecretPayload(CredentialType.USERNAME_PASSWORD, { password: "secret" })
    ).toEqual({ password: "secret" });

    expect(
      validateSecretPayload(CredentialType.SSH_KEY, {
        privateKey: "-----BEGIN OPENSSH PRIVATE KEY-----\nkeydata\n-----END-----",
      })
    ).toHaveProperty("privateKey");

    expect(() =>
      validateSecretPayload(CredentialType.API_TOKEN, { token: "" })
    ).toThrow();
  });

  it("enforces single-target constraint on entity links", () => {
    expect(entityLinkSchema.safeParse({ assetId: "a1" }).success).toBe(true);
    expect(entityLinkSchema.safeParse({ vmId: "v1" }).success).toBe(true);
    expect(entityLinkSchema.safeParse({}).success).toBe(false);
    expect(entityLinkSchema.safeParse({ assetId: "a1", vmId: "v1" }).success).toBe(false);
  });

  it("rate-limits excessive vault reveals at 30/min per user", () => {
    const start = 1_700_000_000_000;
    for (let i = 0; i < 30; i++) {
      expect(() => checkRevealRateLimit("user-1", start + i * 100)).not.toThrow();
    }
    expect(() => checkRevealRateLimit("user-1", start + 5_000)).toThrow(/30\/menit/);
    // Window expires after 60s
    expect(() => checkRevealRateLimit("user-1", start + 65_000)).not.toThrow();
  });
});

describe("Runbooks Diff, Slug & Built-in SOP Templates", () => {
  it("computes accurate line-by-line diff", () => {
    const diff = computeLineDiff("line 1\nold line\nline 3", "line 1\nnew line\nline 3");
    expect(diff.some((d) => d.type === "removed" && d.content === "old line")).toBe(true);
    expect(diff.some((d) => d.type === "added" && d.content === "new line")).toBe(true);
    expect(diff.filter((d) => d.type === "same")).toHaveLength(2);
  });

  it("slugifies titles cleanly", () => {
    expect(slugifyTitle("SOP Deployment & Rollback — ERP Prod!")).toBe(
      "sop-deployment-rollback-erp-prod"
    );
  });

  it("provides 5 built-in SOP templates", () => {
    expect(DEFAULT_RUNBOOK_TEMPLATES).toHaveLength(5);
    for (const tpl of DEFAULT_RUNBOOK_TEMPLATES) {
      expect(tpl.contentMarkdown.length).toBeGreaterThan(50);
    }
  });
});
