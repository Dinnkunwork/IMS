import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { assertPermission, hasPermission } from "@/lib/auth/rbac";
import { redactSensitiveData } from "@/lib/audit";
import { ForbiddenError } from "@/lib/utils";

describe("RBAC Permission Matrix", () => {
  it("grants Super Admin all critical permissions", () => {
    expect(hasPermission(UserRole.SUPER_ADMIN, "users:manage")).toBe(true);
    expect(hasPermission(UserRole.SUPER_ADMIN, "vault:reveal")).toBe(true);
    expect(hasPermission(UserRole.SUPER_ADMIN, "audit:read_all")).toBe(true);
  });

  it("grants Infra Engineer CMDB/IPAM/Vault access but denies user management & full audit", () => {
    expect(hasPermission(UserRole.INFRA_ENGINEER, "cmdb:write")).toBe(true);
    expect(hasPermission(UserRole.INFRA_ENGINEER, "ipam:write")).toBe(true);
    expect(hasPermission(UserRole.INFRA_ENGINEER, "vault:reveal")).toBe(true);
    expect(hasPermission(UserRole.INFRA_ENGINEER, "audit:read_own")).toBe(true);

    expect(hasPermission(UserRole.INFRA_ENGINEER, "users:manage")).toBe(false);
    expect(hasPermission(UserRole.INFRA_ENGINEER, "audit:read_all")).toBe(false);
    expect(hasPermission(UserRole.INFRA_ENGINEER, "settings:write")).toBe(false);
  });

  it("strictly blocks Viewer from Vault, Audit Logs, and all write actions", () => {
    expect(hasPermission(UserRole.VIEWER, "cmdb:read")).toBe(true);
    expect(hasPermission(UserRole.VIEWER, "ipam:read")).toBe(true);

    expect(hasPermission(UserRole.VIEWER, "cmdb:write")).toBe(false);
    expect(hasPermission(UserRole.VIEWER, "vault:read_meta")).toBe(false);
    expect(hasPermission(UserRole.VIEWER, "vault:reveal")).toBe(false);
    expect(hasPermission(UserRole.VIEWER, "audit:read_own")).toBe(false);
    expect(() => assertPermission(UserRole.VIEWER, "vault:reveal")).toThrow(ForbiddenError);
  });

  it("grants Auditor full audit log and vault metadata only — NEVER vault reveal", () => {
    expect(hasPermission(UserRole.AUDITOR, "audit:read_all")).toBe(true);
    expect(hasPermission(UserRole.AUDITOR, "vault:read_meta")).toBe(true);
    expect(hasPermission(UserRole.AUDITOR, "reports:read_all")).toBe(true);

    expect(hasPermission(UserRole.AUDITOR, "vault:reveal")).toBe(false);
    expect(hasPermission(UserRole.AUDITOR, "vault:write")).toBe(false);
    expect(hasPermission(UserRole.AUDITOR, "cmdb:write")).toBe(false);
    expect(() => assertPermission(UserRole.AUDITOR, "vault:reveal")).toThrow(ForbiddenError);
  });
});

describe("Audit Log Secret Redaction", () => {
  it("recursively redacts sensitive keys while preserving safe metadata", () => {
    const input = {
      assetTag: "AST-001",
      password: "super-secret-password",
      nested: {
        apiKey: "sk_live_12345",
        privateKey: "-----BEGIN KEY-----",
        passphrase: "abc",
        encryptedSecret: "base64...",
        safeField: "ok",
      },
      items: [{ token: "jwt-123", name: "node-1" }],
    };

    const redacted = redactSensitiveData(input) as typeof input;
    expect(redacted.assetTag).toBe("AST-001");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.nested.apiKey).toBe("[REDACTED]");
    expect(redacted.nested.privateKey).toBe("[REDACTED]");
    expect(redacted.nested.passphrase).toBe("[REDACTED]");
    expect(redacted.nested.encryptedSecret).toBe("[REDACTED]");
    expect(redacted.nested.safeField).toBe("ok");
    expect(redacted.items[0].token).toBe("[REDACTED]");
    expect(redacted.items[0].name).toBe("node-1");
  });
});
