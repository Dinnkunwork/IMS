import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import {
  BULK_IMPORT_MODULES,
  commitBulkImport,
  parseSpreadsheetRows,
  type BulkImportModule,
} from "@/lib/imports/bulk-import";
import { ValidationError } from "@/lib/utils";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("imports:execute", req.headers);
    const formData = await req.formData();
    const file = formData.get("file");
    const mod = formData.get("module") as BulkImportModule | null;

    if (!mod || !BULK_IMPORT_MODULES.includes(mod)) {
      throw new ValidationError("Modul import tidak valid.");
    }
    if (!(file instanceof File)) {
      throw new ValidationError("File Excel (.xlsx) atau CSV wajib diunggah.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const rawRows = await parseSpreadsheetRows(buffer, file.name);
    const result = await commitBulkImport(mod, rawRows, ctx.actor);

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
