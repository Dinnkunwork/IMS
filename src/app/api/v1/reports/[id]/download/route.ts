import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import { downloadArchivedReport } from "@/services/report.service";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("reports:read_basic", req.headers);
    const { id } = await params;
    const { buffer, fileName, mimeType } = await downloadArchivedReport(id, {
      canReadAll: hasPermission(ctx.user.role, "reports:read_all"),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
