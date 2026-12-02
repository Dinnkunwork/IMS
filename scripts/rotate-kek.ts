import { PrismaClient } from "@prisma/client";
import { getActiveKeyVersion, rewrapEnvelopeDek } from "../src/lib/crypto/envelope";

/**
 * CLI Zero-Downtime KEK Rotation:
 * Membuka DEK tiap kredensial dengan KEK versi lama dan membungkus ulang dengan KEK versi target
 * tanpa menyentuh ciphertext secret.
 *
 * Penggunaan:
 *   IMS_MASTER_KEY_V1=<old_hex> IMS_MASTER_KEY_V2=<new_hex> IMS_MASTER_KEY_VERSION=2 npm run vault:rotate-kek
 */
async function main() {
  const prisma = new PrismaClient();
  const targetVersion = getActiveKeyVersion();

  try {
    const candidates = await prisma.credential.findMany({
      where: {
        deletedAt: null,
        keyVersion: { not: targetVersion },
      },
      select: {
        id: true,
        title: true,
        encryptedSecret: true,
        secretIv: true,
        secretAuthTag: true,
        encryptedDek: true,
        dekIv: true,
        dekAuthTag: true,
        keyVersion: true,
      },
    });

    if (candidates.length === 0) {
      console.log(`[vault:rotate-kek] Semua kredensial sudah menggunakan keyVersion=${targetVersion}.`);
      return;
    }

    console.log(
      `[vault:rotate-kek] Merotasi ${candidates.length} kredensial ke keyVersion=${targetVersion}...`
    );

    let rotated = 0;
    for (const cred of candidates) {
      const rewrapped = rewrapEnvelopeDek(cred, cred.id, targetVersion);
      await prisma.credential.update({
        where: { id: cred.id },
        data: {
          encryptedDek: rewrapped.encryptedDek,
          dekIv: rewrapped.dekIv,
          dekAuthTag: rewrapped.dekAuthTag,
          keyVersion: rewrapped.keyVersion,
        },
      });
      rotated++;
    }

    console.log(`[vault:rotate-kek] Selesai! ${rotated} kredensial berhasil dirotasi ke v${targetVersion}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[vault:rotate-kek] Gagal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
