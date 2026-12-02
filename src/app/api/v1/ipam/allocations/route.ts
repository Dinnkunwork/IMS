import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createIpAllocation, listIpAllocations } from "@/services/ipam.service";
import { ipAllocationCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("ipam:read", req.headers);
    const sp = req.nextUrl.searchParams;
    const items = await listIpAllocations({
      subnetId: sp.get("subnetId") || undefined,
      assetId: sp.get("assetId") || undefined,
      vmId: sp.get("vmId") || undefined,
      search: sp.get("search") || undefined,
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("ipam:write", req.headers);
    const body = await parseJsonBody(req, ipAllocationCreateSchema);
    const created = await createIpAllocation(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
