import { FirewallVendor } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { ValidationError } from "@/lib/utils";
import { commitFirewallConfigImport } from "@/services/firewall.service";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const ctx = await requirePermission("firewall:write", req.headers);
    const { id } = await params;
    const formData = await req.formData();
    const file = formData.get("file");
    const vendorRaw = formData.get("vendor") as FirewallVendor | null;
    const removeMissing = formData.get("removeMissing") === "true";
    const notes = (formData.get("notes") as string | null) || null;

    if (!(file instanceof File)) {
      throw new ValidationError("File konfigurasi firewall wajib diunggah pada field 'file'.");
    }

    const arrayBuf = await file.arrayBuffer();
    const vendorHint =
      vendorRaw && Object.values(FirewallVendor).includes(vendorRaw) ? vendorRaw : undefined;

    const result = await commitFirewallConfigImport({
      firewallId: id,
      fileName: file.name,
      buffer: Buffer.from(arrayBuf),
      vendorHint,
      removeMissing,
      notes,
      actor: ctx.actor,
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
