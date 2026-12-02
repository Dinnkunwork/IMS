import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { deleteVlan, updateVlan } from "@/services/ipam.service";
import { vlanUpdateSchema } from "@/types/schemas";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, vlanUpdateSchema);
    const updated = await updateVlan(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const { id } = await params;
    await deleteVlan(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
