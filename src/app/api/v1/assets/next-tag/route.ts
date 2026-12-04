import { AssetCategory } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { generateNextAssetTag } from "@/lib/assets/tags";
import { requirePermission } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("cmdb:write", req.headers);
    const rawCat = req.nextUrl.searchParams.get("category") || "PHYSICAL_SERVER";
    const validCat = Object.values(AssetCategory).includes(rawCat as AssetCategory)
      ? (rawCat as AssetCategory)
      : AssetCategory.PHYSICAL_SERVER;
    const assetTag = await generateNextAssetTag(validCat);
    return jsonOk({ assetTag });
  } catch (err) {
    return handleApiError(err);
  }
}
