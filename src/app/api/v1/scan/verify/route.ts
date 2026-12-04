import { type NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import {
  checkScanRateLimit,
  clearScanFailures,
  getAssetLabelSettings,
  recordScanFailure,
  verifyLabelPasswordHash,
} from "@/lib/assets/label-auth";
import { recordAuditLog } from "@/lib/audit";
import { getCurrentSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/utils";

const scanVerifySchema = z.object({
  assetTag: z.string().trim().min(2).max(64),
  labelPassword: z.string().max(64).optional().default(""),
});

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkScanRateLimit(ip);
    if (!rate.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        `Terlalu banyak percobaan password label gagal. Coba lagi dalam ${rate.retryAfterSec} detik.`,
        429
      );
    }

    const body = await parseJsonBody(req, scanVerifySchema);
    const session = await getCurrentSession(req.headers);

    const asset = await prisma.asset.findFirst({
      where: {
        assetTag: { equals: body.assetTag, mode: "insensitive" },
        deletedAt: null,
      },
      include: {
        site: { select: { code: true, name: true } },
        rack: { select: { code: true, name: true } },
        parentAsset: { select: { id: true, assetTag: true, name: true } },
        components: {
          where: { deletedAt: null },
          select: {
            id: true,
            assetTag: true,
            name: true,
            category: true,
            status: true,
            vendor: true,
            model: true,
            serialNumber: true,
            componentSpec: true,
          },
          orderBy: [{ category: "asc" }, { assetTag: "asc" }],
        },
        physicalServer: true,
        ipAllocations: {
          select: {
            id: true,
            ipAddress: true,
            role: true,
            interfaceName: true,
            subnet: { select: { cidr: true } },
          },
          orderBy: { ipNumeric: "asc" },
        },
        licenses: {
          select: { id: true, name: true, vendor: true, category: true, version: true, expiryDate: true },
        },
        applicationHosts: {
          select: {
            application: { select: { id: true, code: true, name: true, criticality: true } },
          },
        },
        credentialLinks: {
          where: { credential: { deletedAt: null } },
          select: {
            credential: { select: { id: true, title: true, type: true, environment: true } },
          },
        },
      },
    });

    if (!asset) {
      recordScanFailure(ip);
      throw new NotFoundError("Aset dengan Asset Tag tersebut");
    }

    const actor = session?.actor ?? {
      actorId: null,
      actorEmail: `scanner@${ip}`,
      actorRole: UserRole.VIEWER,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") ?? null,
    };

    if (asset.labelRequirePassword) {
      const settings = await getAssetLabelSettings();
      const targetHash = asset.labelAccessPasswordHash || settings.globalLabelPasswordHash;

      if (!targetHash) {
        throw new ForbiddenError(
          "Password Akses Label belum dikonfigurasi. Hubungi Super Admin untuk mengatur Global Label Password di /settings atau per aset."
        );
      }

      if (!body.labelPassword) {
        throw new ForbiddenError("Password Akses Label wajib diisi.");
      }

      const valid = await verifyLabelPasswordHash(targetHash, body.labelPassword);
      if (!valid) {
        recordScanFailure(ip);
        await recordAuditLog({
          actor,
          action: "ASSET_LABEL_SCAN_FAILED",
          module: "ASSET",
          entityId: asset.id,
          entityLabel: `${asset.assetTag} - ${asset.name}`,
          metadata: { ip },
        });
        throw new ForbiddenError("Password Akses Label salah.");
      }
    }

    clearScanFailures(ip);
    await recordAuditLog({
      actor,
      action: "ASSET_LABEL_SCAN_SUCCESS",
      module: "ASSET",
      entityId: asset.id,
      entityLabel: `${asset.assetTag} - ${asset.name}`,
      metadata: { ip, authenticatedSession: Boolean(session) },
    });

    return jsonOk({
      id: asset.id,
      assetTag: asset.assetTag,
      name: asset.name,
      hostname: asset.hostname,
      category: asset.category,
      status: asset.status,
      environment: asset.environment,
      vendor: asset.vendor,
      model: asset.model,
      serialNumber: asset.serialNumber,
      uStart: asset.uStart,
      uHeight: asset.uHeight,
      warrantyExpiry: asset.warrantyExpiry?.toISOString() ?? null,
      eolDate: asset.eolDate?.toISOString() ?? null,
      picName: asset.picName,
      componentSpec: asset.componentSpec,
      site: asset.site,
      rack: asset.rack,
      parentAsset: asset.parentAsset,
      components: asset.components,
      physicalServer: asset.physicalServer,
      ipAllocations: asset.ipAllocations,
      licenses: asset.licenses.map((l) => ({
        ...l,
        expiryDate: l.expiryDate?.toISOString() ?? null,
      })),
      applications: asset.applicationHosts.map((h) => h.application),
      credentialsCount: asset.credentialLinks.length,
      isAuthenticatedSession: Boolean(session),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
