import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createApplication, listApplications } from "@/services/cmdb.service";
import { applicationCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("cmdb:read", req.headers);
    const search = req.nextUrl.searchParams.get("search") || undefined;
    const items = await listApplications(search);
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const body = await parseJsonBody(req, applicationCreateSchema);
    const created = await createApplication(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
