import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import { globalSearch } from "@/services/cmdb.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("dashboard:read", req.headers);
    const q = req.nextUrl.searchParams.get("q") || "";
    const data = await globalSearch(q, {
      includeUnpublishedRunbooks: hasPermission(ctx.user.role, "runbooks:read_all"),
      includeVaultMeta: hasPermission(ctx.user.role, "vault:read_meta"),
    });
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}
