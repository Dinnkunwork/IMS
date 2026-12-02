import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { deleteSite, updateSite } from "@/services/cmdb.service";
import { siteUpdateSchema } from "@/types/schemas";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, siteUpdateSchema);
    const updated = await updateSite(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const { id } = await params;
    await deleteSite(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
