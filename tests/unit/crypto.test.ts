import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  rewrapEnvelopeDek,
} from "@/lib/crypto/envelope";

const KEK_V1 = crypto.randomBytes(32);
const KEK_V2 = crypto.randomBytes(32);

describe("Envelope Encryption (AES-256-GCM)", () => {
  it("encrypts and decrypts complex secret payloads accurately", () => {
    const payload = {
      password: "S3cur3#Infra!Password",
      privateKey: "-----BEGIN OPENSSH PRIVATE KEY-----\nabc123\n-----END OPENSSH PRIVATE KEY-----",
      passphrase: "my-key-passphrase",
    };
    const ctx = { entityId: "cred_01", entityType: "SSH_KEY" };

    const envelope = encryptSecret(payload, ctx, { version: 1, key: KEK_V1 });
    expect(envelope.keyVersion).toBe(1);
    expect(envelope.encryptedSecret).not.toContain("S3cur3");

    const decrypted = decryptSecret<typeof payload>(envelope, ctx, KEK_V1);
    expect(decrypted).toEqual(payload);
  });

  it("uses unique DEK and IV on every encryption call", () => {
    const payload = { password: "identical-password" };
    const ctx = { entityId: "cred_02", entityType: "USERNAME_PASSWORD" };

    const envA = encryptSecret(payload, ctx, { version: 1, key: KEK_V1 });
    const envB = encryptSecret(payload, ctx, { version: 1, key: KEK_V1 });

    expect(envA.encryptedSecret).not.toBe(envB.encryptedSecret);
    expect(envA.encryptedDek).not.toBe(envB.encryptedDek);
    expect(envA.secretIv).not.toBe(envB.secretIv);
  });

  it("rejects ciphertext swapping across different entityId (AAD protection)", () => {
    const envelope = encryptSecret(
      { token: "tok_prod_123" },
      { entityId: "cred_A", entityType: "API_TOKEN" },
      { version: 1, key: KEK_V1 }
    );

    expect(() =>
      decryptSecret(envelope, { entityId: "cred_B", entityType: "API_TOKEN" }, KEK_V1)
    ).toThrow();
  });

  it("rejects tampered ciphertext or authTag", () => {
    const ctx = { entityId: "cred_tamper", entityType: "USERNAME_PASSWORD" };
    const envelope = encryptSecret({ password: "secret" }, ctx, { version: 1, key: KEK_V1 });

    const buf = Buffer.from(envelope.encryptedSecret, "base64");
    buf[0] ^= 0xff;
    const tampered = { ...envelope, encryptedSecret: buf.toString("base64") };

    expect(() => decryptSecret(tampered, ctx, KEK_V1)).toThrow();
  });

  it("supports zero-downtime KEK rotation without re-encrypting payload", () => {
    const ctx = { entityId: "cred_rot", entityType: "DATABASE_DSN" };
    const original = { connectionString: "postgresql://u:p@10.0.0.5:5432/prod" };

    const envV1 = encryptSecret(original, ctx, { version: 1, key: KEK_V1 });
    const envV2 = rewrapEnvelopeDek(envV1, ctx.entityId, 2, {
      oldKey: KEK_V1,
      newKey: KEK_V2,
    });

    expect(envV2.keyVersion).toBe(2);
    expect(envV2.encryptedSecret).toBe(envV1.encryptedSecret);
    expect(envV2.encryptedDek).not.toBe(envV1.encryptedDek);

    // Must fail with old KEK v1, succeed with new KEK v2
    expect(() => decryptSecret(envV2, ctx, KEK_V1)).toThrow();
    expect(decryptSecret(envV2, ctx, KEK_V2)).toEqual(original);
  });
});
