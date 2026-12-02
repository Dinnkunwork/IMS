import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import {
  deleteRunbookAttachment,
  getRunbookAttachmentFile,
} from "@/services/runbook.service";

type Params = { params: Promise<{ attachmentId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:read_published", req.headers);
    const includeUnpublished = hasPermission(ctx.user.role, "runbooks:read_all");
    const { attachmentId } = await params;

    const { attachment, buffer } = await getRunbookAttachmentFile(
      attachmentId,
      includeUnpublished
    );

    const disposition = attachment.isInlineImage
      ? `inline; filename="${attachment.fileName}"`
      : `attachment; filename="${attachment.fileName}"`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": attachment.mimeType,
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const { attachmentId } = await params;
    await deleteRunbookAttachment(attachmentId, ctx.actor);
    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
