import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";

const trustedOrigins = Array.from(
  new Set(
    [
      process.env.BETTER_AUTH_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS || "")
        .split(",")
        .map((s) => s.trim()),
    ].filter((v): v is string => Boolean(v))
  )
);

export const auth = betterAuth({
  appName: "IMS — Infrastructure Management System",
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  trustedOrigins,
  secret:
    process.env.BETTER_AUTH_SECRET ||
    "dev-only-fallback-secret-replace-in-production-0000000000000000",
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: false,
    password: {
      async hash(password) {
        return argon2Hash(password, {
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 1,
        });
      },
      async verify({ hash, password }) {
        try {
          return await argon2Verify(hash, password);
        } catch {
          return false;
        }
      },
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: UserRole.VIEWER,
        input: false,
      },
      department: {
        type: "string",
        required: false,
        input: false,
      },
      isActive: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 8, // 8 jam kerja
    updateAge: 60 * 30, // perpanjang setiap 30 menit aktivitas
  },
  rateLimit: {
    enabled: true,
    window: 900, // 15 menit
    max: 100,
    customRules: {
      "/sign-in/email": {
        window: 900,
        max: 5,
      },
      "/two-factor/verify-totp": {
        window: 900,
        max: 5,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { id: true, isActive: true },
          });
          if (!user || !user.isActive) {
            return false;
          }
          return { data: session };
        },
        after: async (session) => {
          const user = await prisma.user.update({
            where: { id: session.userId },
            data: { lastLoginAt: new Date() },
            select: { id: true, email: true, role: true },
          });
          await recordAuditLog({
            actor: {
              actorId: user.id,
              actorEmail: user.email,
              actorRole: user.role,
              ipAddress: session.ipAddress ?? null,
              userAgent: session.userAgent ?? null,
            },
            action: "LOGIN_SUCCESS",
            module: "AUTH",
            entityId: user.id,
            entityLabel: user.email,
          });
        },
      },
    },
  },
  plugins: [
    twoFactor({
      issuer: "IMS",
    }),
    nextCookies(),
  ],
});
