import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { restoreRunbookRevision } from "@/services/runbook.service";
import { runbookRestoreSchema } from "@/types/vault-runbook.schemas";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, runbookRestoreSchema);
    const restored = await restoreRunbookRevision(
      id,
      body.version,
      body.changeSummary,
      ctx.actor
    );
    return jsonOk(restored);
  } catch (err) {
    return handleApiError(err);
  }
}
