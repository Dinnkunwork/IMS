import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { downloadArchivedReport } from "@/services/report.service";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("reports:read_basic", req.headers);
    const { id } = await params;
    const { buffer, fileName, mimeType } = await downloadArchivedReport(id);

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
