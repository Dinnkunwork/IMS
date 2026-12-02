import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import {
  BULK_IMPORT_MODULES,
  buildImportTemplateBuffer,
  type BulkImportModule,
} from "@/lib/imports/bulk-import";
import { ValidationError } from "@/lib/utils";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("imports:execute", req.headers);
    const mod = req.nextUrl.searchParams.get("module") as BulkImportModule | null;
    if (!mod || !BULK_IMPORT_MODULES.includes(mod)) {
      throw new ValidationError(
        `Parameter module tidak valid. Gunakan salah satu: ${BULK_IMPORT_MODULES.join(", ")}`
      );
    }

    const buffer = await buildImportTemplateBuffer(mod);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="template-${mod}.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
