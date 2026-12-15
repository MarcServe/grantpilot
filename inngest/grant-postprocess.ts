import { inngest } from "./client";
import { runGrantPostprocess } from "@/lib/grant-postprocess";
import { runWithCronLog } from "@/lib/cron-run-log";

/** Logged like the other jobs, so its share of the Inngest plan shows in CronRunLog. */
export const grantPostprocessRequested = inngest.createFunction(
  { id: "grant-postprocess-requested", name: "Grant Postprocess Worker" },
  { event: "grant/postprocess.requested" },
  async ({ event }) =>
    runWithCronLog(
      { jobName: "Grant Postprocess Worker", route: "inngest/grant-postprocess", trigger: "inngest" },
      () =>
        runGrantPostprocess({
          grantId: String(event.data?.grantId ?? ""),
          applicationUrl: typeof event.data?.applicationUrl === "string" ? event.data.applicationUrl : null,
          context: event.data?.context && typeof event.data.context === "object" ? event.data.context : undefined,
        }),
    ),
);
