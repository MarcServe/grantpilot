import { sourceWorkerConcurrency } from "@/lib/source-crawler-config";
import { inngest } from "./client";
import { runClaimedGrantSource } from "@/lib/grant-sources";
import { runWithCronLog } from "@/lib/cron-run-log";

/**
 * Crawls one source per event. No longer sent: the hourly Vercel cron crawls sources directly.
 * Kept registered so events queued before that change can finish.
 */
export const grantSourceRunRequested = inngest.createFunction(
  { id: "grant-source-run-requested", name: "Grant Source Registry Source Worker", concurrency: [{ limit: sourceWorkerConcurrency(process.env.GRANT_SOURCE_WORKER_CONCURRENCY) }, { limit: 1, key: "event.data.sourceDomain" }] },
  { event: "grant-source/run.requested" },
  async ({ event }) =>
    runWithCronLog(
      { jobName: "Grant Source Registry Source Worker", route: "inngest/grant-source.run", trigger: "inngest" },
      () =>
        runClaimedGrantSource({
          sourceId: String(event.data?.sourceId ?? ""),
          claimToken: typeof event.data?.claimToken === "string" ? event.data.claimToken : null,
        })
    )
);
