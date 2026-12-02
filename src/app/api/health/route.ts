import { NextResponse } from "next/server";
import { loadMasterKey } from "@/lib/crypto/envelope";
import { prisma } from "@/lib/db";

export async function GET() {
  let dbStatus: "connected" | "disconnected" = "disconnected";
  let vaultKeyStatus: "ok" | "error" = "error";
  let vaultKeyHint: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = "connected";
  } catch {
    dbStatus = "disconnected";
  }

  try {
    const { key } = loadMasterKey();
    key.fill(0);
    vaultKeyStatus = "ok";
  } catch (err) {
    vaultKeyStatus = "error";
    vaultKeyHint =
      err instanceof Error && err.message.includes("EACCES")
        ? "Permission denied reading master key file (pastikan dapat dibaca UID 1001)"
        : "Master key tidak ditemukan atau format bukan 32-byte hex/base64";
  }

  const healthy = dbStatus === "connected" && vaultKeyStatus === "ok";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      db: dbStatus,
      vaultKey: vaultKeyStatus,
      ...(vaultKeyHint ? { vaultKeyHint } : {}),
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
