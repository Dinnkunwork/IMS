import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import {
  getRunbookById,
  softDeleteRunbook,
  updateRunbook,
} from "@/services/runbook.service";
import { runbookUpdateSchema } from "@/types/vault-runbook.schemas";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:read_published", req.headers);
    const { id } = await params;
    const data = await getRunbookById(id, {
      includeUnpublished: hasPermission(ctx.user.role, "runbooks:read_all"),
      canReadVaultMeta: hasPermission(ctx.user.role, "vault:read_meta"),
    });
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, runbookUpdateSchema);
    const updated = await updateRunbook(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const { id } = await params;
    await softDeleteRunbook(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
