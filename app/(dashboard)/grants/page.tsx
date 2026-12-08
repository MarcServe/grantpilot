import { collapseDuplicates } from "@/lib/grant-duplicates";
import { isOpenAllYear } from "@/lib/open-all-year-schemes";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import Link from "next/link";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg } from "@/lib/auth";
import { GrantsListClient } from "@/components/grants/grants-list-client";
import { computeUrgency } from "@/lib/urgency";
import { getGrantVerificationWarning } from "@/lib/grant-freshness";
import { isGrantActionableNow, isGrantRecommendableNow } from "@/lib/grant-actionability";
import { getAppliedGrantIds } from "@/lib/applied-grants";
import { grantMatchesFunderLocations, inferFunderLocationsFromProfile } from "@/lib/constants";
import { getServerCache } from "@/lib/server-cache";
import {
  GRANT_FIT_PREVIEW_SELECT_BASE,
  GRANT_FIT_PREVIEW_SELECT_WITH_DECISION,
  getGrantFitPreviews,
  isGrantFitPreviewColumnError,
} from "@/lib/grant-fit-preview";

const GRANT_PAGE_SIZE_OPTIONS = [20, 30, 50] as const;
const DEFAULT_GRANT_PAGE_SIZE = 20;
const GRANT_FETCH_OVERAGE = 2;
const GRANTS_PUBLIC_CACHE_TTL_MS = 60_000;

type GrantsSearchParams = Promise<Record<string, string | string[] | undefined>>;
type GrantSortMode = "newest" | "recommended" | "deadline";
type GrantShelf = "active" | "expired" | "unconfirmed";
/** Most grants with no closing date read for the "date not confirmed" shelf, which is filtered and paged here. */
const UNCONFIRMED_FETCH_LIMIT = 3000;
type GrantUserState = "saved" | "viewed" | "deferred" | "applied" | "dismissed";
type SavedGrantStateRow = {
  grant_id: string;
  status: GrantUserState | null;
};
type GrantListRow = {
  id: string;
  name: string;
  funder: string;
  amount?: number | null;
  deadline?: string | null;
  sectors?: string[] | null;
  regions?: string[] | null;
  applicantTypes?: string[] | null;
  funderLocations?: string[] | null;
  source?: string | null;
  eligibility?: string | null;
  applicationUrl?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
  updatedAt?: string | null;
  updated_at?: string | null;
  url_status?: string | null;
  url_checked_at?: string | null;
  deadlineType?: string | null;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
  applicationUrlQuality?: string | null;
  applicationUrlKind?: string | null;
  opportunityType?: string | null;
  fundingValueType?: string | null;
  applicantMaxAmount?: number | null;
  applicantTypicalAmount?: number | null;
  programmeTotalAmount?: number | null;
  fundingValueEvidence?: string | null;
};

function latestDate(values: (string | null)[]): string | null {
  return values.reduce<string | null>((latest, value) => {
    if (!value) return latest;
    if (!latest) return value;
    return new Date(value).getTime() > new Date(latest).getTime() ? value : latest;
  }, null);
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function normalizePageSize(value: string | undefined): number {
  const parsed = parsePositiveInt(value, DEFAULT_GRANT_PAGE_SIZE);
  return (GRANT_PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed) ? parsed : DEFAULT_GRANT_PAGE_SIZE;
}

function normalizeSort(value: string | undefined): GrantSortMode {
  if (value === "recommended" || value === "deadline") return value;
  return "newest";
}

function normalizeShelf(value: string | undefined): GrantShelf {
  return value === "expired" || value === "unconfirmed" ? value : "active";
}

function buildShelfHref(shelf: GrantShelf): string {
  return shelf === "active" ? "/grants" : `/grants?shelf=${shelf}`;
}

export default async function GrantsPage({
  searchParams,
}: {
  searchParams?: GrantsSearchParams;
}) {
  const params = (await searchParams) ?? {};
  const page = parsePositiveInt(firstParam(params.page), 1);
  const pageSize = normalizePageSize(firstParam(params.pageSize));
  const sortMode = normalizeSort(firstParam(params.sort));
  const shelf = normalizeShelf(firstParam(params.shelf) ?? firstParam(params.status));
  const regionFilter = firstParam(params.region) ?? "";
  const funderFilter = firstParam(params.funder) ?? "";
  const hideExpired = shelf === "active" ? firstParam(params.hideExpired) !== "0" : false;
  const hideBroken = shelf === "active" ? firstParam(params.hideBroken) === "1" : false;

  const { org, orgId } = await getActiveOrg();
  const supabase = getSupabaseAdmin();

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfWeek = new Date();
  startOfWeek.setDate(startOfWeek.getDate() - 7);

  const profile = org.profiles?.[0];
  const hasProfile = !!profile;
  const profileComplete = (profile?.completionScore ?? 0) >= 50;
  const userFunderLocations = inferFunderLocationsFromProfile(profile as {
    funderLocations?: string[] | null;
    location?: string | null;
    country?: string | null;
    region?: string | null;
  } | undefined);
  const appliedGrantIds = profile ? await getAppliedGrantIds(supabase, orgId, profile.id) : new Set<string>();
  const savedGrantIds: string[] = [];
  const grantUserStates: Record<string, GrantUserState> = {};
  if (profileComplete && profile) {
    const { data: savedData } = await supabase
      .from("SavedGrant")
      .select("grant_id, status")
      .eq("organisation_id", orgId)
      .eq("profile_id", profile.id);
    const savedRows = (savedData ?? []) as SavedGrantStateRow[];
    for (const row of savedRows) {
      if (!row.grant_id) continue;
      const status = row.status ?? "saved";
      grantUserStates[row.grant_id] = status;
      if (status === "saved") savedGrantIds.push(row.grant_id);
    }
  }

  const grantsOverviewCacheKey = "grants-overview:v1";
  const [
    latestCreatedResult,
    latestUpdatedResult,
    newTodayResult,
    newThisWeekResult,
    funderOptionsResult,
  ] = await getServerCache(
    grantsOverviewCacheKey,
    { ttlMs: GRANTS_PUBLIC_CACHE_TTL_MS, maxEntries: 10 },
    () => Promise.all([
      supabase.from("Grant").select("createdAt").order("createdAt", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("Grant").select("updatedAt, createdAt").order("updatedAt", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("Grant").select("id", { count: "exact", head: true }).gte("createdAt", startOfToday.toISOString()),
      supabase.from("Grant").select("id", { count: "exact", head: true }).gte("createdAt", startOfWeek.toISOString()),
      supabase.from("Grant").select("funder").order("funder", { ascending: true }).limit(500),
    ])
  );

  // deadlineType: "rolling" marks a grant checked as open all year, which isOpenAllYear reads.
  const grantColumnsBase = `${GRANT_FIT_PREVIEW_SELECT_BASE}, source, applicationUrl, updatedAt, url_checked_at, deadlineType`;
  const grantColumnsWithDecision = `${GRANT_FIT_PREVIEW_SELECT_WITH_DECISION}, source, updatedAt, url_checked_at, deadlineType`;
  const offset = (page - 1) * pageSize;
  const fetchEnd = offset + pageSize * GRANT_FETCH_OVERAGE - 1;
  const nowIso = new Date().toISOString();
  const grantsListCacheKey = [
    "grants-list:v4",
    `shelf:${shelf}`,
    `sort:${sortMode}`,
    `region:${regionFilter || "all"}`,
    `funder:${funderFilter || "all"}`,
    `hideExpired:${hideExpired ? 1 : 0}`,
    `hideBroken:${hideBroken ? 1 : 0}`,
    `page:${page}`,
    `size:${pageSize}`,
    regionFilter === "saved" ? `saved:${savedGrantIds.slice().sort().join(",")}` : "saved:na",
  ].join(":");
  const { data: grantsData, count: totalGrantCount } = await getServerCache(
    grantsListCacheKey,
    { ttlMs: GRANTS_PUBLIC_CACHE_TTL_MS, maxEntries: 100 },
    async () => {
      const runQuery = (columns: string, range?: [number, number]) => {
        let grantsQuery = supabase
          .from("Grant")
          .select(columns, { count: "exact" });

        if (shelf === "expired") {
          grantsQuery = grantsQuery.or(`deadline.lt.${nowIso},url_status.in.(dead,expired)`);
        } else if (shelf === "unconfirmed") {
          // No closing date found yet. Filtered and paged below, so the count is the real one.
          grantsQuery = grantsQuery.is("deadline", null).not("url_status", "in", "(dead,expired)");
        } else {
          // The current shelf only ever lists grants with a known closing date still ahead.
          // "Hide expired" is therefore always on here; the toggle is kept for old links.
          // Grants with no closing date are fetched only when the record says they are open all
          // year; isGrantRecommendableNow then applies the full rule.
          grantsQuery = grantsQuery.or(
            [
              `deadline.gte.${startOfToday.toISOString()}`,
              `and(deadline.is.null,or(deadlineType.eq.rolling,name.ilike.*start up loan*,name.ilike.*startup loan*,name.ilike.*general export facility*,description.ilike.*rolling basis*,description.ilike.*open all year*,description.ilike.*apply at any time*,description.ilike.*year-round*,eligibility.ilike.*rolling basis*,eligibility.ilike.*open all year*))`,
            ].join(","),
          );
        }
        if (hideBroken) {
          grantsQuery = grantsQuery.not("url_status", "in", "(dead,expired)");
        }
        if (funderFilter) {
          grantsQuery = grantsQuery.eq("funder", funderFilter);
        }
        if (regionFilter === "saved") {
          grantsQuery = savedGrantIds.length > 0
            ? grantsQuery.in("id", savedGrantIds)
            : grantsQuery.eq("id", "__no_saved_grants__");
        }

        if (sortMode === "deadline") {
          grantsQuery = grantsQuery.order("deadline", { ascending: true, nullsFirst: false });
        } else {
          grantsQuery = grantsQuery.order("createdAt", { ascending: false });
        }
        // A tie-breaker, so paging never skips or repeats a grant.
        grantsQuery = grantsQuery.order("id");

        return grantsQuery.range(...(range ?? [offset, fetchEnd]));
      };
      if (shelf === "unconfirmed") {
        // The database returns at most 1,000 rows a request: read the shelf in pages.
        const rows: unknown[] = [];
        let columns = grantColumnsWithDecision;
        for (let from = 0; from < UNCONFIRMED_FETCH_LIMIT; from += 1000) {
          let page = await runQuery(columns, [from, from + 999]);
          if (page.error && from === 0 && isGrantFitPreviewColumnError(page.error.message)) {
            columns = grantColumnsBase;
            page = await runQuery(columns, [from, from + 999]);
          }
          if (page.error) return page;
          rows.push(...((page.data ?? []) as unknown[]));
          if ((page.data ?? []).length < 1000) break;
        }
        return { data: rows, count: rows.length, error: null };
      }
      const result = await runQuery(grantColumnsWithDecision);
      if (result.error && isGrantFitPreviewColumnError(result.error.message)) {
        return runQuery(grantColumnsBase);
      }
      return result;
    }
  );
  const candidateGrants = (Array.isArray(grantsData) ? grantsData : []) as unknown as GrantListRow[];
  const candidateShelf = candidateGrants
    // Open: a known closing date still ahead, or checked as open all year.
    // Date not confirmed: usable grants whose closing date we could not find, with a funder page
    // to check it on. Shown here only, never in matches or emails, which may not include a grant
    // that could already have closed.
    .filter((grant) => {
      if (shelf === "expired") return !isGrantActionableNow(grant);
      if (shelf === "unconfirmed") return isGrantActionableNow(grant) && !isOpenAllYear(grant) && Boolean(resolveGrantSourceLinks(grant).directUrl);
      return isGrantRecommendableNow(grant);
    })
    .filter((grant) => !appliedGrantIds.has(grant.id))
    .filter((grant) => {
      if (regionFilter === "recommended") {
        return grantMatchesFunderLocations(grant.funderLocations ?? [], userFunderLocations);
      }
      if (regionFilter && regionFilter !== "saved") {
        return grantMatchesFunderLocations(grant.funderLocations ?? [], [regionFilter]);
      }
      return true;
    });
  // One card per scheme on the page: the same grant is often stored from several sources.
  const unconfirmedAll = shelf === "unconfirmed" ? collapseDuplicates(candidateShelf) : [];
  const grants = shelf === "unconfirmed"
    ? unconfirmedAll.slice(offset, offset + pageSize)
    : collapseDuplicates(candidateShelf).slice(0, pageSize);

  const latestCreatedAt = latestDate([
    (latestCreatedResult.data as { createdAt?: string; created_at?: string } | null)?.createdAt ??
      (latestCreatedResult.data as { created_at?: string } | null)?.created_at ??
      null,
  ]);
  const latestRefreshAt = latestDate([
    (latestUpdatedResult.data as { updatedAt?: string; updated_at?: string; createdAt?: string; created_at?: string } | null)?.updatedAt ??
      (latestUpdatedResult.data as { updated_at?: string; createdAt?: string; created_at?: string } | null)?.updated_at ??
      (latestUpdatedResult.data as { createdAt?: string; created_at?: string } | null)?.createdAt ??
      (latestUpdatedResult.data as { created_at?: string } | null)?.created_at ??
      null,
  ]);
  const newTodayCount = newTodayResult.count ?? 0;
  const newThisWeekCount = newThisWeekResult.count ?? 0;
  const totalItems = shelf === "unconfirmed" ? unconfirmedAll.length : totalGrantCount ?? grants.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const funderOptions = Array.from(
    new Set((funderOptionsResult.data ?? []).map((row: { funder?: string | null }) => row.funder).filter((value): value is string => Boolean(value)))
  );

  const fitPreviews = grants.length > 0
    ? await getGrantFitPreviews({
        supabase,
        organisationId: orgId,
        profile: profileComplete ? profile as Record<string, unknown> : null,
        grants,
        userFunderLocations,
        grantUserStates,
        appliedGrantIds,
      })
    : {};
  const cachedScores = Object.fromEntries(
    Object.entries(fitPreviews)
      .filter(([, preview]) => preview.score != null)
      .map(([grantId, preview]) => [
        grantId,
        {
          score: preview.score as number,
          summary: preview.summary ?? undefined,
          scoringSource: preview.scoringSource ?? undefined,
        },
      ])
  );

  return (
    <div className="mx-auto max-w-7xl min-w-0 px-4 py-6 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#071a3a]">Grant Library</h1>
          <p className="mt-1 text-muted-foreground">
            {shelf === "expired"
              ? "Closed and unavailable opportunities."
              : shelf === "unconfirmed"
                ? "Grants whose closing date we could not confirm. They may still be open: check the date with the funder before you apply."
                : "Every open grant we hold, with a closing date still ahead."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/grants/eligible" className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            My Matches
          </Link>
          <Link href="/apply-by-link" className="shrink-0 rounded-lg border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted">
            Apply by link
          </Link>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: shelf === "expired" ? "In the archive" : shelf === "unconfirmed" ? "Date not confirmed" : "Open grants", value: totalItems.toLocaleString("en-GB") },
          { label: "New this week", value: newThisWeekCount.toLocaleString("en-GB") },
          { label: "New today", value: newTodayCount.toLocaleString("en-GB") },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0 rounded-2xl border bg-card p-3 sm:p-4">
            <div className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{stat.label}</div>
            <div className="text-xl font-bold tracking-tight text-[#071a3a] sm:text-2xl">{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 inline-flex rounded-xl border bg-card p-1 text-sm font-semibold" role="tablist" aria-label="Which grants to show">
        <Link
          href={buildShelfHref("active")}
          role="tab"
          aria-selected={shelf === "active"}
          className={`rounded-lg px-4 py-1.5 ${shelf === "active" ? "bg-blue-600 text-white" : "text-[#243a5a] hover:bg-muted"}`}
        >
          Open
        </Link>
        <Link
          href={buildShelfHref("expired")}
          role="tab"
          aria-selected={shelf === "expired"}
          className={`rounded-lg px-4 py-1.5 ${shelf === "expired" ? "bg-blue-600 text-white" : "text-[#243a5a] hover:bg-muted"}`}
        >
          Closed
        </Link>
        <Link
          href={buildShelfHref("unconfirmed")}
          role="tab"
          aria-selected={shelf === "unconfirmed"}
          className={`rounded-lg px-4 py-1.5 ${shelf === "unconfirmed" ? "bg-blue-600 text-white" : "text-[#243a5a] hover:bg-muted"}`}
        >
          Date not confirmed
        </Link>
      </div>

      <GrantsListClient
        grants={grants.map((g) => {
          const urgency = computeUrgency(g.deadline ?? null);
          const raw = g as { createdAt?: string; created_at?: string; url_status?: string; url_checked_at?: string };
          const createdAt = raw.createdAt ?? raw.created_at ?? null;
          return {
            id: g.id,
            name: g.name,
            funder: g.funder,
            amount: g.amount ?? null,
            deadline: g.deadline ?? null,
            openAllYear: shelf === "active" && isOpenAllYear(g),
            dateUnconfirmed: shelf === "unconfirmed",
            sectors: g.sectors ?? [],
            regions: g.regions ?? [],
            applicantTypes: g.applicantTypes ?? [],
            funderLocations: g.funderLocations ?? [],
            source: g.source ?? null,
            eligibility: g.eligibility ?? "",
            applicationUrl: g.applicationUrl ?? "",
            urgencyLevel: urgency.level,
            urgencyLabel: urgency.label,
            createdAt,
            urlStatus: raw.url_status ?? null,
            urlCheckedAt: raw.url_checked_at ?? null,
            verificationWarning: getGrantVerificationWarning(g)?.message ?? null,
          };
        })}
        userFunderLocations={userFunderLocations}
        hasProfile={hasProfile}
        profileComplete={profileComplete}
        cachedScores={cachedScores}
        fitPreviews={fitPreviews}
        savedGrantIds={savedGrantIds}
        grantUserStates={grantUserStates}
        funderOptions={funderOptions}
        serverPagination={{
          page,
          pageSize,
          totalItems,
          totalPages,
          sortMode,
          shelf,
          regionFilter,
          funderFilter,
          hideExpired,
          hideBroken,
        }}
      />
    </div>
  );
}
