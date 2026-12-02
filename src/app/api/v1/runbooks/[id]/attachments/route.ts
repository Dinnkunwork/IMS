import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { ValidationError } from "@/lib/utils";
import { uploadRunbookAttachment } from "@/services/runbook.service";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("runbooks:write", req.headers);
    const { id } = await params;
    const formData = await req.formData();
    const file = formData.get("file");
    const isInlineImage = formData.get("isInlineImage") === "true";

    if (!(file instanceof File)) {
      throw new ValidationError("File lampiran wajib diunggah pada field 'file'.");
    }

    const arrayBuf = await file.arrayBuffer();
    const created = await uploadRunbookAttachment({
      runbookId: id,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      buffer: Buffer.from(arrayBuf),
      isInlineImage,
      actor: ctx.actor,
    });

    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
