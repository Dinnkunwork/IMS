import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { downloadFirewallConfigBackup } from "@/services/firewall.service";

type Params = { params: Promise<{ backupId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:backup_download", req.headers);
    const { backupId } = await params;
    const { backup, buffer } = await downloadFirewallConfigBackup(backupId, ctx.actor);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backup.fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
