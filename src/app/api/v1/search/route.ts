import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { globalSearch } from "@/services/cmdb.service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("dashboard:read", req.headers);
    const q = req.nextUrl.searchParams.get("q") || "";
    const data = await globalSearch(q);
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}
