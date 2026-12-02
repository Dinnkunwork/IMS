import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { parsePagination } from "@/lib/utils";
import { canReadAllAuditLogs, listAuditLogs } from "@/services/admin.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("audit:read_own", req.headers);
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip, take } = parsePagination(sp);

    const { items, total } = await listAuditLogs({
      actorIdFilter: canReadAllAuditLogs(ctx.user.role) ? undefined : ctx.user.id,
      module: sp.get("module") || undefined,
      action: sp.get("action") || undefined,
      skip,
      take,
    });

    return jsonOk(items, { page, pageSize, total });
  } catch (err) {
    return handleApiError(err);
  }
}
