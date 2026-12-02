import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { getFirewallById } from "@/services/firewall.service";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("firewall:read", req.headers);
    const { id } = await params;
    const fw = await getFirewallById(id);
    return jsonOk(fw);
  } catch (err) {
    return handleApiError(err);
  }
}
