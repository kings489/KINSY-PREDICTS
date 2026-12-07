/**
 * Next.js instrumentation hook.
 * Seeds the covered competitions on server boot so the dashboard, the accuracy
 * tracker and the booking-code flow always have data — without blocking startup.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSeeded } = await import("@/server/db/seed");
    ensureSeeded()
      .then((summary) => {
        if (summary) {
          console.log(
            `[kinsy] seeded ${summary.fixtures} fixtures / ${summary.predictions} predictions in ${summary.durationMs}ms`,
          );
        }
      })
      .catch((error) => console.error("[kinsy] background seed failed", error));
  } catch (error) {
    console.error("[kinsy] instrumentation unavailable", error);
  }
}
