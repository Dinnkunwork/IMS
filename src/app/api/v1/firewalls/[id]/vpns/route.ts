import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createFirewallVpn } from "@/services/firewall.service";
import { firewallVpnCreateSchema } from "@/types/firewall.schemas";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, firewallVpnCreateSchema);
    const created = await createFirewallVpn(id, body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
