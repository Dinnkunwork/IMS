import { VmStatus } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { parsePagination } from "@/lib/utils";
import { createVm, listVms } from "@/services/cmdb.service";
import { vmCreateSchema } from "@/types/schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("cmdb:read", req.headers);
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip, take } = parsePagination(sp);
    const status = sp.get("status") as VmStatus | null;
    const hostAssetId = sp.get("hostAssetId") || undefined;
    const search = sp.get("search") || undefined;

    const { items, total } = await listVms({
      search,
      hostAssetId,
      status: status && Object.values(VmStatus).includes(status) ? status : undefined,
      skip,
      take,
    });
    return jsonOk(items, { page, pageSize, total });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("cmdb:write", req.headers);
    const body = await parseJsonBody(req, vmCreateSchema);
    const created = await createVm(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
