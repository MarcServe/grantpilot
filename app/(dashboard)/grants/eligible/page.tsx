import { getProfileMatchWindow } from "@/lib/profile-matches";
import { profileCompletionFields } from "@/lib/profile-completion";
import { criteriaEnabled } from "@/lib/criteria-flags";
import { MATCH_ORDERS, MatchOverview, type MatchOrder } from "@/components/grants/match-overview";
import { isGenericProgrammeName, pickTopMatches } from "@/lib/fit-checks";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ArrowRight, Building2, ChevronDown } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BatchedEligibleGrantsList, type MatchesResponse } from "@/components/grants/batched-eligible-grants-list";
import { BusinessDnaMatchHealth } from "@/components/profile/business-dna-match-health";
import { getMatchHealthReport } from "@/lib/match-health";
import {
  optionalEligibleMatchSection,
  type EligibleMatchSection,
} from "@/lib/eligible-match-rules";
import { getProfileBootstrapStatus } from "@/lib/profile-bootstrap-status";

const MATCH_PAGE_SIZE_OPTIONS = [20, 30, 50] as const;
const DEFAULT_MATCH_PAGE_SIZE = 20;
const MATCH_HEALTH_ASSESSMENT_LIMIT = 300;

type MatchSearchParams = Promise<{
  page?: string;
  pageSize?: string;
  tier?: string;
  section?: string;
  top?: string;
  order?: string;
}>;

function normalizePage(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1;
}

function normalizePageSize(raw: string | undefined): number {
  const parsed = Number(raw);
  return (MATCH_PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_MATCH_PAGE_SIZE;
}

function buildMatchesHref(
  pageSize: number,
  tier: EligibleMatchSection | null,
): string {
  const params = new URLSearchParams();
  if (tier) params.set("tier", tier);
  if (pageSize !== DEFAULT_MATCH_PAGE_SIZE)
    params.set("pageSize", String(pageSize));
  const query = params.toString();
  return query ? `/grants/eligible?${query}` : "/grants/eligible";
}

export default async function EligibleGrantsPage({
  searchParams,
}: {
  searchParams: MatchSearchParams;
}) {
  const params = await searchParams;
  const initialPage = normalizePage(params.page);
  const pageSize = params.top === "5" ? 5 : normalizePageSize(params.pageSize);
  const activeTier = optionalEligibleMatchSection(
    params.tier ?? params.section,
  );
  const { org, orgId } = await getActiveOrg();
  const supabase = getSupabaseAdmin();

  const profile = org.profiles?.[0];
  const completionScore =
    (
      profile as
        { completionScore?: number; completion_score?: number } | undefined
    )?.completionScore ??
    (profile as { completion_score?: number } | undefined)?.completion_score ??
    0;
  const profileId = (profile as { id?: string } | undefined)?.id;

  if (!profile || !profileId) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-6 sm:p-6">
        <Link
          href="/dashboard"
          className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Dashboard
        </Link>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Building2 className="h-10 w-10 text-muted-foreground" />
            <h2 className="mt-4 text-lg font-semibold">
              Create your business profile
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              We need your profile to match you with eligible grants.
            </p>
            <Link href="/profile" className="mt-4">
              <Button size="sm">
                Go to Profile <ArrowRight className="ml-1 h-3 w-3" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const previewPromise = getProfileMatchWindow(orgId, profileId, 0);
  const matchHealthPromise = getMatchHealthReport({
    supabase,
    orgId,
    profile: profile as Record<string, unknown> & { id: string },
    assessmentLimit: MATCH_HEALTH_ASSESSMENT_LIMIT,
  });
  const bootstrapStatusPromise = getProfileBootstrapStatus({
    supabase,
    organisationId: orgId,
    profileId,
    completionScore,
  });

  const checkedCountPromise = supabase
    .from("EligibilityAssessment")
    .select("grant_id", { count: "exact", head: true })
    .eq("organisation_id", orgId)
    .eq("profile_id", profileId)
    .then(({ count }) => count ?? 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:p-6">
      <Link
        href="/dashboard"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Dashboard
      </Link>

      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">Grant matches</h1>
        <p className="mt-1 text-muted-foreground">
          Find the right funding. See what fits. Know what to check.
        </p>
      </div>

      {completionScore < 50 && (
        <Card className="mb-6 border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40">
          <CardContent className="flex items-center gap-3 py-4">
            <Building2 className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                Profile completion: {completionScore}%
              </p>
              <p className="text-sm text-amber-700 dark:text-amber-300">
                Complete at least 50% of your profile to unlock full AI-powered
                matching.{" "}
                <Link href="/profile" className="font-medium underline">
                  Complete profile
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Suspense fallback={<MatchOverviewSkeleton />}>
        <InitialOpportunityBatch
          previewPromise={previewPromise}
          bootstrapStatusPromise={bootstrapStatusPromise}
          checkedCountPromise={checkedCountPromise}
          activeTier={activeTier}
          initialPage={initialPage}
          pageSize={pageSize}
          profileId={profileId}
          profile={profile as Record<string, unknown>}
          order={(MATCH_ORDERS as readonly string[]).includes(params.order ?? "") ? (params.order as MatchOrder) : "recommended"}
          listOpen={Boolean(activeTier) || initialPage > 1 || params.top === "5" || Boolean(params.pageSize)}
          footer={
            !criteriaEnabled() ? (
              <Suspense fallback={<BusinessDnaMatchHealthSkeleton />}>
                <BusinessDnaMatchHealthPanel
                  matchHealthPromise={matchHealthPromise}
                  profile={profile as Record<string, unknown>}
                />
              </Suspense>
            ) : null
          }
        />
      </Suspense>

    </div>
  );
}

function MatchOverviewSkeleton() {
  return (
    <div role="status" aria-label="Loading your matches" className="mb-6 space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-24 animate-pulse rounded-2xl border bg-muted/50" />
        ))}
      </div>
      <div className="h-12 animate-pulse rounded-2xl border bg-muted/50" />
      {[0, 1, 2].map((item) => (
        <div key={item} className="h-56 animate-pulse rounded-2xl border bg-muted/50" />
      ))}
    </div>
  );
}

async function BusinessDnaMatchHealthPanel({
  matchHealthPromise,
  profile,
}: {
  matchHealthPromise: Promise<Awaited<ReturnType<typeof getMatchHealthReport>>>;
  profile: Record<string, unknown>;
}) {
  const matchHealth = await matchHealthPromise;
  return <BusinessDnaMatchHealth report={matchHealth} profile={profile} />;
}

function BusinessDnaMatchHealthSkeleton() {
  return (
    <div className="mb-6 rounded-xl border border-amber-100 bg-amber-50/50 p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-5 w-56 animate-pulse rounded bg-amber-100" />
          <div className="h-4 w-full max-w-2xl animate-pulse rounded bg-amber-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-amber-100" />
        </div>
        <div className="h-10 w-44 animate-pulse rounded bg-amber-100" />
      </div>
    </div>
  );
}

function compactPounds(value: number): string {
  if (value >= 1_000_000) return `£${Number((value / 1_000_000).toFixed(1))}m`;
  if (value >= 1_000) return `£${Number((value / 1_000).toFixed(1))}k`;
  return `£${Math.round(value)}`;
}

function fundingTargetLabel(profile: Record<string, unknown>): string | null {
  const min = Number(profile.fundingMin);
  const max = Number(profile.fundingMax);
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  if (hasMin && hasMax && max !== min) return `${compactPounds(min)} to ${compactPounds(max)} target`;
  if (hasMin || hasMax) return `${compactPounds(hasMin ? min : max)} target`;
  return null;
}

async function InitialOpportunityBatch({ previewPromise, bootstrapStatusPromise, checkedCountPromise, activeTier, initialPage, pageSize, profileId, profile, listOpen, footer, order }: {
  footer?: React.ReactNode; order: MatchOrder;
  previewPromise: ReturnType<typeof getProfileMatchWindow>; activeTier: EligibleMatchSection | null;
  bootstrapStatusPromise: ReturnType<typeof getProfileBootstrapStatus>;
  checkedCountPromise: PromiseLike<number>;
  initialPage: number; pageSize: number; profileId: string;
  profile: Record<string, unknown>; listOpen: boolean;
}) {
  const [preview, bootstrapStatus, checkedCount] = await Promise.all([
    previewPromise,
    bootstrapStatusPromise.catch(() => null),
    Promise.resolve(checkedCountPromise).catch(() => 0),
  ]);
  const matched = [...preview.sections.suggested, ...preview.sections.within_reach];
  const picks = pickTopMatches(
    matched
      // A grant is only recommended with a known closing date, or evidence it is open all year.
      .filter((grant) => grant.fitChecks && !grant.recordIssue && (grant.deadline || grant.openAllYear) && !isGenericProgrammeName(grant.grantName, grant.funder))
      .map((grant) => ({
        grantId: grant.grantId,
        score: grant.score,
        minutes: grant.effort?.estimatedMinutes ?? null,
        fitChecks: grant.fitChecks!,
        grant,
      })),
  ).map((pick) => ({ kind: pick.kind, grant: pick.grant.grant }));
  // The same three grants, re-ordered on request. "Recommended" keeps quickest, local, best fit.
  if (order === "fit") picks.sort((a, b) => b.grant.score - a.grant.score);
  if (order === "quickest")
    picks.sort((a, b) => (a.grant.effort?.estimatedMinutes ?? Infinity) - (b.grant.effort?.estimatedMinutes ?? Infinity));
  if (order === "award")
    picks.sort((a, b) => (b.grant.fundingValue?.amount ?? b.grant.amount ?? 0) - (a.grant.fundingValue?.amount ?? a.grant.amount ?? 0));
  const orderHrefs = Object.fromEntries(
    MATCH_ORDERS.map((option) => [option, option === "recommended" ? "/grants/eligible" : `/grants/eligible?order=${option}`]),
  ) as Record<MatchOrder, string>;
  const totalListed =
    preview.counts.suggested + preview.counts.within_reach + preview.counts.other + preview.counts.needs_review + preview.counts.reviewed;
  const purposes = Array.isArray(profile.fundingPurposes) ? (profile.fundingPurposes as string[]) : [];

  return <>
      <MatchOverview
        picks={picks}
        checkedCount={Math.max(checkedCount, preview.scannedCount)}
        matchedCount={matched.length}
        matchedCountIsMinimum={preview.scannedCount === 80}
        allChecksMetCount={matched.filter((grant) => grant.fitChecks?.metCount === 3).length}
        queuedCount={bootstrapStatus?.showStatus ? bootstrapStatus.pending + bootstrapStatus.running : 0}
        order={order}
        orderHrefs={orderHrefs}
        needs={{
          fundingTarget: fundingTargetLabel(profile),
          purposes,
          location: String(profile.location ?? "").trim() || null,
        }}
      />

      <details className="group mb-6 rounded-2xl border bg-card" open={listOpen}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-muted/60 [&::-webkit-details-marker]:hidden">
          <span>
            Show all matches
            {totalListed > 0 && (
              <span className="ml-2 font-normal text-muted-foreground">
                {totalListed}{preview.scannedCount === 80 ? "+" : ""} scored grants, with filters and search
              </span>
            )}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="border-t px-3 py-4 sm:px-4">
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>Show per batch</span>
            {(MATCH_PAGE_SIZE_OPTIONS as readonly number[]).map((size) => (
              <Link
                key={size}
                href={buildMatchesHref(size, activeTier)}
                className={size === pageSize ? "font-semibold text-primary" : "hover:text-foreground"}
              >
                {size}
              </Link>
            ))}
          </div>
      {criteriaEnabled() && preview.missingFacts.length > 0 && (
        <section className="mb-5 rounded-xl border bg-blue-50 p-4 dark:bg-blue-950/30">
          <h2 className="font-semibold">
            Answer once, clarify more opportunities in this batch
          </h2>
          <ul className="mt-2 space-y-2">
            {preview.missingFacts.slice(0, 5).map((f) => {
              const field = profileCompletionFields(preview.profile).find(
                (p) => p.key === f.field,
              );
              return (
                <li key={f.field}>
                  <Link
                    className="text-blue-700 underline dark:text-blue-300"
                    href={`/profile?step=${field?.step ?? 7}&field=${f.field}`}
                  >
                    Confirm {field?.label ?? f.field} — could clarify {f.count}{" "}
                    opportunities in this batch
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
<BatchedEligibleGrantsList profileId={profileId} key={`${profileId}:${preview.version}:${pageSize}`} initialTier={activeTier} initialPage={initialPage} pageSize={pageSize}
    initialBatches={Object.fromEntries(Object.entries(preview.sections).map(([tier, grants]) => {
      const take = grants.slice(0, pageSize);
      const moreInWindow = grants.length > pageSize;
      const hasMore = moreInWindow || preview.scannedCount === 80;
      return [tier, { grants: take, page: 1, hasMore, availableCandidateCount: grants.length,
        availableCandidateCountIsEstimate: hasMore, nextCursor: hasMore ? moreInWindow ? `0:${take.length}` : "80:0" : null }];
    })) as Record<EligibleMatchSection, MatchesResponse>} />
          {footer && <div className="mt-6">{footer}</div>}
        </div>
      </details>
  </>;
}
