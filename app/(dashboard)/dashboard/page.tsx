import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Building2, ChevronDown } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg } from "@/lib/auth";
import { getProfileMatchWindow } from "@/lib/profile-matches";
import { getProfileBootstrapStatus } from "@/lib/profile-bootstrap-status";
import { isGenericProgrammeName, pickTopMatches } from "@/lib/fit-checks";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import { applicationNeedsOutcomeReminder } from "@/lib/outcome-feedback";
import { planAllowsForOrg } from "@/lib/plan-features";
import { FundingDashboard, type ApplicationProgress } from "@/components/dashboard/funding-dashboard";
import { ApplicationCardWithDelete } from "@/components/dashboard/application-card-with-delete";
import { DashboardNotificationChannels } from "@/components/dashboard/notification-channels-card";
import type { MatchOverviewPick } from "@/components/grants/match-overview";

type MatchSummary = {
  picks: MatchOverviewPick[];
  matchedCount: number;
  matchedCountIsMinimum: boolean;
  allChecksMetCount: number;
  scannedCount: number;
};

const EMPTY_MATCHES: MatchSummary = {
  picks: [],
  matchedCount: 0,
  matchedCountIsMinimum: false,
  allChecksMetCount: 0,
  scannedCount: 0,
};

/** The same top options the Grant matches page leads with. */
async function loadMatchSummary(orgId: string, profileId: string): Promise<MatchSummary> {
  const preview = await getProfileMatchWindow(orgId, profileId, 0);
  const matched = [...preview.sections.suggested, ...preview.sections.within_reach];
  const picks = pickTopMatches(
    matched
      .filter(
        (grant) =>
          grant.fitChecks &&
          !grant.recordIssue &&
          (grant.deadline || grant.openAllYear) &&
          !isGenericProgrammeName(grant.grantName, grant.funder),
      )
      .map((grant) => ({
        grantId: grant.grantId,
        score: grant.score,
        minutes: grant.effort?.estimatedMinutes ?? null,
        fitChecks: grant.fitChecks!,
        grant,
      })),
  ).map((pick) => ({ kind: pick.kind, grant: pick.grant.grant }));
  return {
    picks,
    matchedCount: matched.length,
    matchedCountIsMinimum: preview.scannedCount === 80,
    allChecksMetCount: matched.filter((grant) => grant.fitChecks?.metCount === 3).length,
    scannedCount: preview.scannedCount,
  };
}

/** Never let a slow match query hold the whole dashboard: fall back to an empty state. */
function withTimeout<T>(work: Promise<T>, fallback: T, ms: number): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export default async function DashboardPage() {
  const { org, orgId, user } = await getActiveOrg();
  const rawUser = user as Record<string, unknown> | undefined;
  const supabase = getSupabaseAdmin();
  const profile = org.profiles?.[0];
  const profileId = (profile as { id?: string } | undefined)?.id;
  const completionScore = profile?.completionScore ?? 0;

  const displayName =
    profile?.businessName?.trim() ||
    org.name?.trim() ||
    String(rawUser?.name ?? rawUser?.fullName ?? rawUser?.email ?? "there")
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase()) ||
    "there";

  if (!profile || !profileId) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <Building2 className="mx-auto h-10 w-10 text-blue-600" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#071a3a]">Start with your business</h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Add your website and we will build your Business DNA, then match you to funding.
        </p>
        <Link
          href="/profile"
          className="mt-5 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Create your Business DNA <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const [
    matches,
    bootstrapStatus,
    checkedCountResult,
    totalApplicationsResult,
    activeApplicationsResult,
    submittedApplicationsResult,
    recentApplicationsResult,
    outcomeRows,
    latestAssessmentResult,
  ] = await Promise.all([
    withTimeout(loadMatchSummary(orgId, profileId), EMPTY_MATCHES, 20_000),
    getProfileBootstrapStatus({ supabase, organisationId: orgId, profileId, completionScore }).catch(() => null),
    supabase
      .from("EligibilityAssessment")
      .select("grant_id", { count: "exact", head: true })
      .eq("organisation_id", orgId)
      .eq("profile_id", profileId),
    supabase.from("Application").select("id", { count: "exact", head: true }).eq("organisationId", orgId),
    supabase
      .from("Application")
      .select("id", { count: "exact", head: true })
      .eq("organisationId", orgId)
      .in("status", ["FILLING", "REVIEW_REQUIRED"]),
    supabase
      .from("Application")
      .select("id", { count: "exact", head: true })
      .eq("organisationId", orgId)
      .in("status", ["SUBMITTED", "APPROVED"]),
    supabase
      .from("Application")
      .select("*, Grant(*)")
      .eq("organisationId", orgId)
      .order("createdAt", { ascending: false })
      .limit(3),
    supabase
      .from("ApplicationOutcome")
      .select("applicationId, outcome")
      .eq("organisationId", orgId)
      .order("updatedAt", { ascending: false })
      .limit(20),
    supabase
      .from("EligibilityAssessment")
      .select("updated_at")
      .eq("organisation_id", orgId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const total = totalApplicationsResult.count ?? 0;
  const inReview = activeApplicationsResult.count ?? 0;
  const submitted = submittedApplicationsResult.count ?? 0;
  const progress: ApplicationProgress = { draft: Math.max(total - inReview - submitted, 0), inReview, submitted };
  const checkedCount = Math.max(checkedCountResult.count ?? 0, matches.scannedCount);

  const soonest = matches.picks
    .map((pick) => pick.grant.deadline)
    .filter((deadline): deadline is string => Boolean(deadline))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const soonestDisplay = soonest ? grantDeadlineDisplay(soonest) : null;

  const outcomeByApplicationId = new Map<string, string>();
  for (const row of outcomeRows.data ?? []) {
    const outcome = row as { applicationId?: string; outcome?: string };
    if (outcome.applicationId && outcome.outcome) outcomeByApplicationId.set(outcome.applicationId, outcome.outcome);
  }
  const recentApplications = (recentApplicationsResult.data ?? []).map(
    (app: {
      Grant?: { name: string; funder: string };
      createdAt: string;
      id: string;
      status: string;
      stopped_at?: string;
      stoppedAt?: string;
    }) => ({
      id: app.id,
      status: app.status,
      createdAt: app.createdAt,
      grant: app.Grant ?? { name: "", funder: "" },
      displayStatus: app.status === "FAILED" && (app.stopped_at ?? app.stoppedAt) ? "STOPPED" : app.status,
    }),
  );

  const phoneNumber = (rawUser?.phoneNumber ?? rawUser?.phone_number) as string | null | undefined;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <FundingDashboard
        displayName={displayName}
        picks={matches.picks}
        checkedCount={checkedCount}
        matchedCount={matches.matchedCount}
        matchedCountIsMinimum={matches.matchedCountIsMinimum}
        allChecksMetCount={matches.allChecksMetCount}
        queuedCount={bootstrapStatus?.showStatus ? bootstrapStatus.pending + bootstrapStatus.running : 0}
        progress={progress}
        nextDeadline={soonestDisplay ? { date: soonestDisplay.date, note: soonestDisplay.urgency } : null}
      />

      {recentApplications.length > 0 && (
        <section aria-labelledby="recent-applications">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="recent-applications" className="text-lg font-bold tracking-tight text-[#071a3a]">
              Recent applications
            </h2>
            <Link href="/applications" className="text-sm font-semibold text-blue-700 hover:underline">
              View all
            </Link>
          </div>
          <div className="space-y-2">
            {recentApplications.map((app) => (
              <ApplicationCardWithDelete
                key={app.id}
                id={app.id}
                grantName={app.grant.name}
                funder={app.grant.funder}
                displayStatus={app.displayStatus}
                createdAt={app.createdAt}
                needsOutcomeReminder={
                  ["SUBMITTED", "APPROVED"].includes(app.status) &&
                  applicationNeedsOutcomeReminder(outcomeByApplicationId.get(app.id))
                }
                canMarkSubmitted={!["SUBMITTED", "APPROVED"].includes(app.status)}
              />
            ))}
          </div>
        </section>
      )}

      <details className="group rounded-2xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-muted/60 [&::-webkit-details-marker]:hidden">
          <span>
            Alerts and notifications
            <span className="ml-2 font-normal text-muted-foreground">Email and WhatsApp, timing and timezone</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="border-t p-3 sm:p-4">
          <Suspense fallback={null}>
            <DashboardNotificationChannels
              initialWhatsappOptIn={Boolean(rawUser?.whatsappOptIn ?? rawUser?.whatsapp_opt_in)}
              initialHasPhone={Boolean(phoneNumber && String(phoneNumber).trim().length >= 10)}
              whatsappAlertsEnabled={planAllowsForOrg(org, "whatsapp_opportunity_alerts")}
              preferredTimezone={(org as { preferredTimezone?: string | null }).preferredTimezone ?? null}
              lastEligibilityRun={(latestAssessmentResult.data?.updated_at as string | undefined) ?? null}
              eligibilityGrantCount={checkedCount}
            />
          </Suspense>
        </div>
      </details>
    </div>
  );
}
