import { FirewallVendor } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { ValidationError } from "@/lib/utils";
import { previewFirewallConfigImport } from "@/services/firewall.service";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    await requirePermission("firewall:write", req.headers);
    const { id } = await params;
    const formData = await req.formData();
    const file = formData.get("file");
    const vendorRaw = formData.get("vendor") as FirewallVendor | null;

    if (!(file instanceof File)) {
      throw new ValidationError("File konfigurasi firewall wajib diunggah pada field 'file'.");
    }

    const content = await file.text();
    const vendorHint =
      vendorRaw && Object.values(FirewallVendor).includes(vendorRaw) ? vendorRaw : undefined;

    const preview = await previewFirewallConfigImport({
      firewallId: id,
      fileName: file.name,
      content,
      vendorHint,
    });

    return jsonOk(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
