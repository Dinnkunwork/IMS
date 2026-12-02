import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { deleteSubnet, getSubnetDetail, updateSubnet } from "@/services/ipam.service";
import { subnetUpdateSchema } from "@/types/schemas";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("ipam:read", req.headers);
    const { id } = await params;
    const detail = await getSubnetDetail(id);
    return jsonOk(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, subnetUpdateSchema);
    const updated = await updateSubnet(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const { id } = await params;
    await deleteSubnet(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
