import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createVlan, listVlans } from "@/services/ipam.service";
import { vlanCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("ipam:read", req.headers);
    const siteId = req.nextUrl.searchParams.get("siteId") || undefined;
    const items = await listVlans(siteId);
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const body = await parseJsonBody(req, vlanCreateSchema);
    const created = await createVlan(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
