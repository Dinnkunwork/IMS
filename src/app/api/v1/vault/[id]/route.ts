import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import {
  getCredentialMetaById,
  softDeleteCredential,
  updateCredential,
} from "@/services/vault.service";
import { credentialUpdateSchema } from "@/types/vault-runbook.schemas";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("vault:read_meta", req.headers);
    const { id } = await params;
    const item = await getCredentialMetaById(id);
    return jsonOk(item);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("vault:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, credentialUpdateSchema);
    const updated = await updateCredential(id, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("vault:write", req.headers);
    const { id } = await params;
    await softDeleteCredential(id, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
