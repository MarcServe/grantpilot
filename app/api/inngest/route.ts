import { inngestJobsEnabled } from "@/lib/inngest-limits";
import { criteriaRefreshRequested } from "@/inngest/criteria-refresh";
import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import {
  grantSync,
  grantSyncGrantsGovPageRequested,
  grantSyncSourceRequested,
} from "@/inngest/grant-sync";
import { deadlineReminder } from "@/inngest/deadline-reminder";
import { outcomeFeedbackReminder } from "@/inngest/outcome-feedback-reminder";
import { monitorSession } from "@/inngest/monitor-session";
import {
  eligibilityDeepScoreProcessRequested,
  eligibilityProfileBackfillRequested,
  eligibilityRefresh,
  eligibilityRefreshEnqueueRequested,
  eligibilityRefreshRequested,
} from "@/inngest/eligibility-refresh";
import { grantDiscovery } from "@/inngest/grant-discovery";
import { grantFormUrlScout } from "@/inngest/grant-form-url-scout";
// Sources are crawled by the hourly Vercel cron (/api/cron/grant-source-crawler). The worker stays
// registered only so events already queued can finish; nothing sends new ones.
import { grantSourceRunRequested } from "@/inngest/grant-source-crawler";
import { grantDiscoveryEnqueue } from "@/inngest/grant-discovery-enqueue";
import { grantDiscoveryProcess } from "@/inngest/grant-discovery-process";
import { grantUrlHealthSweep } from "@/inngest/grant-url-health-sweep";
import {
  dailyNotificationDigestRequested,
  dailyNotificationSafeguard,
} from "@/inngest/daily-notification-safeguard";
import { grantPostprocessRequested } from "@/inngest/grant-postprocess";
import { oneAndDoneRequested } from "@/inngest/one-and-done";

// Preview builds register no jobs: see inngestJobsEnabled.
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: !inngestJobsEnabled() ? [] : [
    criteriaRefreshRequested,
    grantSync,
    grantSyncSourceRequested,
    grantSyncGrantsGovPageRequested,
    grantSourceRunRequested,
    grantDiscoveryEnqueue,
    grantDiscoveryProcess,
    deadlineReminder,
    outcomeFeedbackReminder,
    monitorSession,
    eligibilityRefresh,
    eligibilityRefreshEnqueueRequested,
    eligibilityRefreshRequested,
    eligibilityProfileBackfillRequested,
    eligibilityDeepScoreProcessRequested,
    grantDiscovery,
    grantFormUrlScout,
    grantUrlHealthSweep,
    grantPostprocessRequested,
    dailyNotificationSafeguard,
    dailyNotificationDigestRequested,
    oneAndDoneRequested,
  ],
});
