import cron from "node-cron";
import { runAlertEvaluation } from "@/lib/notifications/alert-evaluator";

let scheduled = false;

export function startDailyAlertScheduler() {
  if (scheduled) return;
  scheduled = true;

  // Jalankan evaluasi alert & expiry setiap hari pukul 07:00 waktu server
  cron.schedule("0 7 * * *", async () => {
    try {
      const res = await runAlertEvaluation(true);
      console.log("[IMS Scheduler] Daily alert evaluation:", JSON.stringify(res));
    } catch (err) {
      console.error(
        "[IMS Scheduler] Daily alert evaluation error:",
        err instanceof Error ? err.message : err
      );
    }
  });
}
