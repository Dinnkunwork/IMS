import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import {
  dispatchNotificationMessage,
  getNotificationConfig,
} from "@/lib/notifications/alert-evaluator";
import { ValidationError } from "@/lib/utils";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("settings:write", req.headers);
    const cfg = await getNotificationConfig();
    if (!cfg || (!cfg.webhookEnabled && !cfg.smtpEnabled)) {
      throw new ValidationError(
        "Aktifkan minimal satu channel notifikasi (Webhook atau SMTP) dan simpan pengaturan terlebih dahulu."
      );
    }

    const result = await dispatchNotificationMessage(
      cfg,
      "[IMS] Test Notifikasi Berhasil",
      `Pesan uji coba dari Infrastructure Management System (IMS) dikirim oleh ${ctx.user.email} pada ${new Date().toISOString()}.`
    );

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
