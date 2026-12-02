import { AssetCategory, AssetStatus } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { parsePagination } from "@/lib/utils";
import { createAsset, listAssets } from "@/services/cmdb.service";
import { assetCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("cmdb:read", req.headers);
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip, take } = parsePagination(sp);
    const category = sp.get("category") as AssetCategory | null;
    const status = sp.get("status") as AssetStatus | null;
    const siteId = sp.get("siteId") || undefined;
    const search = sp.get("search") || undefined;

    const { items, total } = await listAssets({
      search,
      category: category && Object.values(AssetCategory).includes(category) ? category : undefined,
      status: status && Object.values(AssetStatus).includes(status) ? status : undefined,
      siteId,
      skip,
      take,
    });
    return jsonOk(items, { page, pageSize, total });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const body = await parseJsonBody(req, assetCreateSchema);
    const created = await createAsset(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
