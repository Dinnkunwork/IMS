import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createFirewallUnit, listFirewalls } from "@/services/firewall.service";
import { firewallUnitCreateSchema } from "@/types/firewall.schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("firewall:read", req.headers);
    const items = await listFirewalls();
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const body = await parseJsonBody(req, firewallUnitCreateSchema);
    const created = await createFirewallUnit(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
