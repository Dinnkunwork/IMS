import { PrismaClient, RunbookStatus, UserRole } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_RUNBOOK_TEMPLATES } from "../src/lib/runbooks/templates";
import { storageService } from "../src/lib/storage/minio";

const prisma = new PrismaClient();

async function applySqlConstraints() {
  const sqlPath = path.join(process.cwd(), "prisma", "sql", "constraints.sql");
  if (!fs.existsSync(sqlPath)) return;
  const sql = fs.readFileSync(sqlPath, "utf8");

  // Eksekusi statement SQL secara terpisah (menjaga blok DO $$ ... $$; utuh)
  const statements: string[] = [];
  let buffer = "";
  let inDollarBlock = false;

  for (const rawLine of sql.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("--")) continue;
    buffer += rawLine + "\n";

    if (trimmed.includes("DO $$")) {
      inDollarBlock = true;
    } else if (inDollarBlock && trimmed.endsWith("$$;")) {
      inDollarBlock = false;
      statements.push(buffer.trim());
      buffer = "";
    } else if (!inDollarBlock && trimmed.endsWith(";")) {
      statements.push(buffer.trim());
      buffer = "";
    }
  }

  for (const stmt of statements) {
    await prisma.$executeRawUnsafe(stmt);
  }
  console.log(`[seed] Applied ${statements.length} PostgreSQL constraints & search indexes.`);
}

async function seedAdminUser() {
  const email = (process.env.IMS_SEED_ADMIN_EMAIL || "admin@ims.local").toLowerCase();
  const password = process.env.IMS_SEED_ADMIN_PASSWORD || "ChangeMeNow!2026";
  const name = process.env.IMS_SEED_ADMIN_NAME || "Super Admin IMS";

  // Self-heal akun credential lama yang sempat memakai email sebagai accountId (Better Auth mewajibkan accountId = userId)
  await prisma.$executeRawUnsafe(
    `UPDATE "Account" SET "accountId" = "userId" WHERE "providerId" = 'credential' AND "accountId" <> "userId";`
  );

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] Super Admin (${email}) already exists.`);
    return existing;
  }

  if (password.length < 12) {
    throw new Error(
      `IMS_SEED_ADMIN_PASSWORD harus minimal 12 karakter (saat ini ${password.length} karakter). Perbarui .env lalu jalankan ulang.`
    );
  }

  const passwordHash = await hash(password, {
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        name,
        role: UserRole.SUPER_ADMIN,
        department: "IT Infrastructure",
        isActive: true,
        emailVerified: true,
      },
    });
    await tx.account.create({
      data: {
        userId: created.id,
        accountId: created.id,
        providerId: "credential",
        password: passwordHash,
      },
    });
    return created;
  });

  console.log(`[seed] Created Super Admin: ${email}`);
  return user;
}

async function seedDefaultSettings() {
  const defaults: Array<{ key: string; value: object }> = [
    {
      key: "company_branding",
      value: {
        companyName: "PT Infrastruktur Internal",
        divisionName: "Divisi IT Infrastructure & Operations",
        address: "Data Center Pusat",
        logoObjectKey: null,
        signers: {
          preparedBy: "Infra Engineer",
          reviewedBy: "IT Infrastructure Lead",
          approvedBy: "Head of IT",
        },
      },
    },
    {
      key: "alert_thresholds",
      value: {
        warrantyWarningDays: 60,
        warrantyCriticalDays: 30,
        eolWarningDays: 90,
        subnetUtilizationWarningPct: 80,
        credentialRotationWarningDays: 14,
        runbookReviewWarningDays: 14,
      },
    },
  ];

  for (const item of defaults) {
    await prisma.systemSetting.upsert({
      where: { key: item.key },
      update: {},
      create: { key: item.key, value: item.value },
    });
  }
  console.log("[seed] Default system settings ensured.");
}

async function seedRunbookTemplates(adminUserId: string) {
  let created = 0;
  for (const tpl of DEFAULT_RUNBOOK_TEMPLATES) {
    const existing = await prisma.runbook.findFirst({
      where: { slug: tpl.slug, deletedAt: null },
      select: { id: true },
    });
    if (existing) continue;

    await prisma.runbook.create({
      data: {
        slug: tpl.slug,
        title: tpl.title,
        category: tpl.category,
        status: RunbookStatus.PUBLISHED,
        tags: tpl.tags,
        contentMarkdown: tpl.contentMarkdown,
        currentVersion: 1,
        isTemplate: true,
        revisions: {
          create: {
            version: 1,
            title: tpl.title,
            contentMarkdown: tpl.contentMarkdown,
            changeSummary: "Initial SOP template",
            authorId: adminUserId,
          },
        },
      },
    });
    created++;
  }
  console.log(`[seed] Runbook SOP templates ensured (${created} newly created).`);
}

async function ensureBucketsWithRetry(maxAttempts = 5, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await storageService.ensureBuckets();
      console.log("[seed] MinIO private buckets ensured.");
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        console.warn(
          `[seed] MinIO bucket init skipped after ${maxAttempts} attempts (akan dibuat otomatis saat upload pertama):`,
          err instanceof Error ? err.message : err
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function main() {
  await applySqlConstraints();
  const admin = await seedAdminUser();
  await seedDefaultSettings();
  await seedRunbookTemplates(admin.id);
  await ensureBucketsWithRetry();
  console.log("[seed] IMS seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
