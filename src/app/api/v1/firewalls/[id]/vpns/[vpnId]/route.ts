import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { deleteFirewallVpn } from "@/services/firewall.service";

type Params = { params: Promise<{ id: string; vpnId: string }> };

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id, vpnId } = await params;
    await deleteFirewallVpn(id, vpnId, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
