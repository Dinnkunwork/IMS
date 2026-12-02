import { type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-handler";
import { recordAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/session";
import { runAlertEvaluation } from "@/lib/notifications/alert-evaluator";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("settings:write", req.headers);
    const result = await runAlertEvaluation(true);
    await recordAuditLog({
      actor: ctx.actor,
      action: "ALERT_EVALUATION_MANUAL",
      module: "SETTINGS",
      entityLabel: `Upserted ${result.alertsUpserted} alerts`,
    });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
