import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createUser, listUsers } from "@/services/admin.service";
import { userCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("users:read", req.headers);
    const items = await listUsers();
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:manage", req.headers);
    const body = await parseJsonBody(req, userCreateSchema);
    const created = await createUser(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
