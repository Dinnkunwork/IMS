import { RunbookCategory, RunbookStatus } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import { createRunbook, listRunbooks } from "@/services/runbook.service";
import { runbookCreateSchema } from "@/types/vault-runbook.schemas";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("runbooks:read_published", req.headers);
    const includeUnpublished = hasPermission(ctx.user.role, "runbooks:read_all");
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category") as RunbookCategory | null;
    const status = sp.get("status") as RunbookStatus | null;
    const templatesOnly = sp.get("templates") === "true" ? true : undefined;

    const items = await listRunbooks({
      search: sp.get("search") || undefined,
      category: category && Object.values(RunbookCategory).includes(category) ? category : undefined,
      status: status && Object.values(RunbookStatus).includes(status) ? status : undefined,
      includeUnpublished,
      templatesOnly,
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const body = await parseJsonBody(req, runbookCreateSchema);
    const created = await createRunbook(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
