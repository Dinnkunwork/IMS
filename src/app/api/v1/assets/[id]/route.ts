import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { getAssetById, softDeleteAsset, updateAsset } from "@/services/cmdb.service";
import { assetUpdateSchema } from "@/types/schemas";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("cmdb:read", req.headers);
    const { id } = await params;
    const asset = await getAssetById(id);
    return jsonOk(asset);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, assetUpdateSchema);
    const updated = await updateAsset(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const { id } = await params;
    await softDeleteAsset(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
