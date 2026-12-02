import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createFirewallRule } from "@/services/firewall.service";
import { firewallRuleCreateSchema } from "@/types/firewall.schemas";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id } = await params;
    const body = await parseJsonBody(req, firewallRuleCreateSchema);
    const created = await createFirewallRule(id, body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
