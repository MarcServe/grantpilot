/**
 * The most parallel runs one function may declare on our Inngest plan.
 *
 * Inngest rejects the whole app sync when any single function asks for more. A rejected sync
 * leaves the previously registered functions running, so new jobs never start and removed
 * jobs keep going. Every concurrency setting goes through this cap.
 */
export const INNGEST_PLAN_CONCURRENCY_LIMIT = 5;

export function withinInngestPlan(limit: number): number {
  return Number.isFinite(limit) && limit >= 1 ? Math.min(INNGEST_PLAN_CONCURRENCY_LIMIT, Math.floor(limit)) : 1;
}

/**
 * Whether this build may register background jobs with Inngest.
 *
 * Every Vercel preview build shares the production database and keys. If a preview registers
 * its jobs, Inngest runs each scheduled job once per registered build, against live data, with
 * code that may not have been reviewed. Only the production build, and a developer's own
 * machine (no VERCEL_ENV), register jobs.
 */
export function inngestJobsEnabled(vercelEnv: string | undefined = process.env.VERCEL_ENV): boolean {
  const env = (vercelEnv ?? "").trim().toLowerCase();
  return env === "" || env === "production";
}
