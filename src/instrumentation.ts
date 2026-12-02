export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV !== "test") {
    const { startDailyAlertScheduler } = await import("@/lib/notifications/scheduler");
    startDailyAlertScheduler();
  }
}
