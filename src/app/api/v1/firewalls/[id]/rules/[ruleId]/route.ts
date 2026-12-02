import { type NextRequest } from "next/server";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { deleteFirewallRule, updateFirewallRule } from "@/services/firewall.service";
import { firewallRuleUpdateSchema } from "@/types/firewall.schemas";

type Params = { params: Promise<{ id: string; ruleId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id, ruleId } = await params;
    const body = await parseJsonBody(req, firewallRuleUpdateSchema);
    const updated = await updateFirewallRule(id, ruleId, body, ctx.actor);
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id, ruleId } = await params;
    await deleteFirewallRule(id, ruleId, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
