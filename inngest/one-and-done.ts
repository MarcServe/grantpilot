import { inngest } from "@/inngest/client";
import { runEligibilityRefreshJob } from "@/inngest/eligibility-refresh";
import { checkUsageLimit, recordUsage } from "@/lib/plan-check";
import { ONE_AND_DONE_MAX, preparationCount, type ReadyGrant } from "@/lib/one-and-done";
import { directLinkFor, draftAnswersForGrant, loadOneAndDonePicksPreferring, sendOneAndDoneEmail } from "@/lib/one-and-done-server";

/**
 * "One and done" for Short on time: score the business against open funding, pick the top grants,
 * draft the application answers for as many as the plan's application preps allow, then email
 * the funder's own links and a pointer to the Grant Question Assistant. Nothing is submitted.
 */
export const oneAndDoneRequested = inngest.createFunction(
  {
    id: "one-and-done-requested",
    name: "One and done: match, check and prepare",
    // One run per business at a time, and at most one a day for the same business.
    concurrency: { key: "event.data.profileId", limit: 1 },
    idempotency: "event.data.profileId",
    retries: 2,
  },
  { event: "one-and-done/requested" },
  async ({ event, step }) => {
    const orgId = String(event.data?.orgId ?? "").trim();
    const profileId = String(event.data?.profileId ?? "").trim();
    const userId = String(event.data?.userId ?? "").trim();
    if (!orgId || !profileId || !userId) return { skipped: "missing ids" };
    // The grants the visitor was shown before signing up ("Create my free account and prepare these").
    const shownGrantIds = Array.isArray(event.data?.grantIds) ? (event.data.grantIds as unknown[]).map(String).slice(0, 3) : [];

    // Fresh scores for this business, without the usual digest email (this job sends its own).
    await step.run("score", () =>
      runEligibilityRefreshJob({ orgIdsFilter: new Set([orgId]), bypassCache: true, refreshReason: "one_and_done", sendNotifications: false }).then((r) => ({
        profilesProcessed: r.profilesProcessed,
        layer3Scored: r.layer3Scored,
      })),
    );

    let picks = await step.run("pick", () => loadOneAndDonePicksPreferring(orgId, profileId, shownGrantIds));
    if (picks.length === 0) {
      // A brand-new profile is still being scored in the background: give it a few minutes.
      await step.sleep("wait-for-scores", "5m");
      picks = await step.run("pick-again", () => loadOneAndDonePicksPreferring(orgId, profileId, shownGrantIds));
    }

    // Infinity doesn't survive a step's JSON, so "unlimited" is sent as a large number.
    const remaining = await step.run("allowance", async () => {
      const { remaining } = await checkUsageLimit(orgId, "autofill");
      return Number.isFinite(remaining) ? remaining : 1000;
    });
    const top = picks.slice(0, ONE_AND_DONE_MAX);
    const toDraft = preparationCount(top.length, remaining);

    // Count successful drafts, not positions: a grant that fails to draft doesn't use a prep,
    // so the next one still gets prepared.
    const grants: ReadyGrant[] = [];
    let draftedCount = 0;
    let skippedForPlan = 0;
    for (const pick of top) {
      let drafted = false;
      if (draftedCount >= toDraft) skippedForPlan += 1;
      else {
        drafted = await step.run(`draft-${pick.grantId}`, async () => {
          try {
            await draftAnswersForGrant({ orgId, profileId, userId, pick });
            await recordUsage(orgId, "autofill");
            return true;
          } catch (error) {
            // One grant failing shouldn't stop the others or the email.
            console.error("[one-and-done] draft failed", pick.grantId, error);
            return false;
          }
        });
        if (drafted) draftedCount += 1;
      }
      grants.push({
        grantId: pick.grantId,
        grantName: pick.grantName,
        funder: pick.funder,
        deadline: pick.deadline,
        fitChecks: pick.fitChecks
          ? { company: pick.fitChecks.company, funding: pick.fitChecks.funding, terms: pick.fitChecks.terms, metCount: pick.fitChecks.metCount }
          : null,
        drafted,
        directUrl: directLinkFor(pick),
      });
    }
    const notDraftedForPlan = skippedForPlan;

    const email = await step.run("email", () => sendOneAndDoneEmail({ orgId, profileId, userId, grants, notDraftedForPlan }));
    return { picks: top.length, drafted: grants.filter((g) => g.drafted).length, notDraftedForPlan, emailed: email.sent };
  },
);
