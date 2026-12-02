import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { revealCredentialSecret } from "@/services/vault.service";
import { credentialRevealSchema } from "@/types/vault-runbook.schemas";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("vault:reveal", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, credentialRevealSchema);
    const revealed = await revealCredentialSecret(id, body.mode, ctx.actor);

    return jsonOk(revealed, undefined, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        Pragma: "no-cache",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
