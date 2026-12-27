import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Building2, ChevronDown } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg } from "@/lib/auth";
import { redirect } from "next/navigation";
import { isAdviserAccount } from "@/lib/account-type";
import { readAccountView } from "@/lib/account-view";
import { EMPTY_TOP_MATCHES, loadTopMatches } from "@/lib/top-matches";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import { applicationNeedsOutcomeReminder } from "@/lib/outcome-feedback";
import { planAllowsForOrg } from "@/lib/plan-features";
import {
  FundingDashboard,
  MatchCountTiles,
  NextDeadlineTile,
  StatTileSkeleton,
  TopOptionsBody,
  TopOptionsSkeleton,
  type ApplicationProgress,
} from "@/components/dashboard/funding-dashboard";
import { ApplicationCardWithDelete } from "@/components/dashboard/application-card-with-delete";
import { FundingPlanCard } from "@/components/dashboard/funding-plan-card";
import { BusinessCheckCard } from "@/components/dashboard/business-check-card";
import { SituationSync } from "@/components/dashboard/situation-sync";
import { loadFundingSituation } from "@/lib/funding-situation";
import { DashboardNotificationChannels } from "@/components/dashboard/notification-channels-card";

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

type TopMatches = Awaited<ReturnType<typeof loadTopMatches>>;

/** Streamed pieces: each waits for the match calculation; the rest of the page is already shown. */
async function TopOptions({ matches }: { matches: Promise<TopMatches> }) {
  return <TopOptionsBody picks={(await matches).picks} />;
}

async function MatchTiles({ matches, assessedCount }: { matches: Promise<TopMatches>; assessedCount: number }) {
  const m = await matches;
  return (
    <MatchCountTiles
      checkedCount={Math.max(assessedCount, m.scannedCount)}
      matchedCount={m.matchedCount}
      matchedCountIsMinimum={m.matchedCountIsMinimum}
      allChecksMetCount={m.allChecksMetCount}
    />
  );
}

async function DeadlineTile({ matches }: { matches: Promise<TopMatches> }) {
  const soonest = (await matches).picks
    .map((pick) => ({ deadline: pick.grant.deadline, grantId: pick.grant.grantId }))
    .filter((item): item is { deadline: string; grantId: string } => Boolean(item.deadline))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))[0];
  const display = soonest ? grantDeadlineDisplay(soonest.deadline) : null;
  return <NextDeadlineTile nextDeadline={soonest && display ? { date: display.date, note: display.urgency, grantId: soonest.grantId } : null} />;
}

/** "Your funding plan", streamed in; shown only when the business described its situation. */
async function FundingPlan({ profileId }: { profileId: string }) {
  const situation = await loadFundingSituation(profileId).catch(() => null);
  return situation ? <FundingPlanCard situation={situation} /> : null;
}

export default async function DashboardPage({ searchParams }: { searchParams?: Promise<{ own?: string }> }) {
  const { org, orgId, user, role } = await getActiveOrg();
  // An adviser account's home is its client list, unless it opened a client, is working in a
  // client's workspace, or asked for its own business dashboard (?own=1).
  const own = (await searchParams)?.own === "1";
  const activeIsClient = (org.profiles?.[0] as { isClient?: unknown } | undefined)?.isClient === true;
  const businessView = (await readAccountView(user.memberships)) === "business";
  if (!own && !businessView && role !== "ADVISER" && !activeIsClient && isAdviserAccount(user.memberships)) redirect("/clients");
  const rawUser = user as Record<string, unknown> | undefined;
  const supabase = getSupabaseAdmin();
  const profile = org.profiles?.[0];
  const profileId = (profile as { id?: string } | undefined)?.id;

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

  // Started now, awaited only inside the streamed pieces below: the page does not wait for it.
  const matches = withTimeout(loadTopMatches(orgId, profileId), EMPTY_TOP_MATCHES, 20_000);

  const [
    checkedCountResult,
    totalApplicationsResult,
    activeApplicationsResult,
    submittedApplicationsResult,
    recentApplicationsResult,
    outcomeRows,
    latestAssessmentResult,
  ] = await Promise.all([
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
  const assessedCount = checkedCountResult.count ?? 0;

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
        progress={progress}
        topOptions={
          <Suspense fallback={<TopOptionsSkeleton />}>
            <TopOptions matches={matches} />
          </Suspense>
        }
        matchTiles={
          <Suspense fallback={<><StatTileSkeleton label="Grants searched" /><StatTileSkeleton label="Grants matched" /></>}>
            <MatchTiles matches={matches} assessedCount={assessedCount} />
          </Suspense>
        }
        deadlineTile={
          <Suspense fallback={<StatTileSkeleton label="Next deadline" />}>
            <DeadlineTile matches={matches} />
          </Suspense>
        }
      />

      <SituationSync />
      <Suspense fallback={null}>
        <FundingPlan profileId={profileId} />
      </Suspense>

      <Suspense fallback={null}>
        <BusinessCheckCard organisationId={orgId} profileId={profileId} />
      </Suspense>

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
              eligibilityGrantCount={assessedCount}
            />
          </Suspense>
        </div>
      </details>
    </div>
  );
}
