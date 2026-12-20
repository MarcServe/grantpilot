import { unstable_cache } from "next/cache";
import { minimumTradingMonths } from "@/lib/company-record";
import { grantMatchesFunderLocations } from "@/lib/constants";
import { isRepayable, MATCH_FUNDING_WORDING } from "@/lib/fit-checks";
import { estimateGrantEffort, type GrantEffortInput } from "@/lib/grant-effort";
import { isGrantRecommendableNow } from "@/lib/grant-actionability";
import { collapseDuplicates, preferredRecord } from "@/lib/grant-duplicates";
import { isGovernmentFunder } from "@/lib/government-funders";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * Live counts behind the public "blocker" pages: how many open UK funding options suit people
 * with poor credit, a young or established company, no money of their own to put in, or who
 * want no personal risk.
 *
 * Each rule is deliberately cautious, so a count never claims more than the data shows:
 * - When the funder's own page has been read (verified quote stored as `fitReading`), that
 *   reading decides the term.
 * - Otherwise only safe inferences are made from the listing: a grant that is not repayable
 *   needs no personal guarantee and no credit check, and a listing that never mentions match
 *   funding or a minimum trading period is counted as not asking for one.
 */

export type CountableGrant = Omit<GrantEffortInput, "name"> & {
  name: string;
  funder?: string | null;
  opportunityType?: string | null;
  eligibility?: string | null;
  description?: string | null;
  objectives?: string | null;
};

/** The parts of a funder-page reading these counts use. */
export type ReadingTerms = {
  personalGuarantee?: { kind?: string } | null;
  matchFunding?: { percent?: number } | null;
  /** Verified rules from the funder's page; only trading-history rules (area G02) are used here. */
  rules?: Array<{ area?: string; text?: string }> | null;
} | null;

export type GrantTraits = {
  repayable: boolean;
  noPersonalGuarantee: boolean;
  noCreditCheck: boolean;
  noMatchFunding: boolean;
  /** The longest minimum trading period the listing states, in months; null when none. */
  minTradingMonths: number | null;
  /** True when the listing limits it to young businesses (e.g. "trading for less than 3 years"). */
  youngBusinessesOnly: boolean;
  governmentBacked: boolean;
  /** Grant, finance (loans, equity) or support (accelerators, advice). */
  route: FundingRoute;
  /** Under two hours of work for a business whose Business DNA is complete ("Time to apply"). */
  quickToApply: boolean;
};

/** "Quick to apply": the work the "Time to apply" estimate shows, for a complete Business DNA. */
export const QUICK_APPLY_MINUTES = 120;

export type FundingRoute = "grant" | "finance" | "support";

const CREDIT_WORDING = /\bcredit (check|score|history|record|rating|search)\b|\bcredit ?worth/;
const WORD_NUMBERS = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|eighteen";
const YOUNG_ONLY_WORDING = new RegExp(
  `\\b(less than|under|no more than|fewer than|within (the|their|its) first)\\s+(${WORD_NUMBERS})\\s*(months?|years?)\\b[^.]{0,40}\\b(trad|old|establish|incorporat|operat|in business)` +
    `|\\b(trading|incorporated|established|operating)\\s+(for\\s+)?(less than|under|no more than|fewer than)\\s+(${WORD_NUMBERS})\\s*(months?|years?)\\b` +
    `|\\bpre-?revenue (only|businesses only)\\b|\\bnew(ly)? (formed|established) businesses only\\b`,
);

function listingText(grant: CountableGrant): string {
  return [grant.eligibility, grant.description, grant.objectives].filter(Boolean).join(" ").toLowerCase();
}

const SUPPORT_WORDING = /\b(accelerator|incubat\w*|mentor(ing)?|business support|advice service|support programme|bootcamp|coaching)\b/;

function routeFor(grant: CountableGrant, repayable: boolean): FundingRoute {
  if (repayable) return "finance";
  // The opportunity type is mostly empty, so the name decides; a name that says "grant" stays a grant.
  const label = `${grant.opportunityType ?? ""} ${grant.name ?? ""}`.toLowerCase();
  if (SUPPORT_WORDING.test(label) && !/\bgrants?\b|\bfund(ing)?\b/.test(label)) return "support";
  return "grant";
}

/** What one grant offers someone with each blocker. Pure, so it can be tested. */
export function grantTraits(grant: CountableGrant, reading: ReadingTerms = null): GrantTraits {
  const text = listingText(grant);
  const repayable = isRepayable(grant) || /\bequity\b/.test(text);

  const guarantee = reading?.personalGuarantee?.kind;
  const noPersonalGuarantee =
    guarantee === "not_required" ? true : guarantee === "required" ? false : !repayable && !/personal guarantee/.test(text);

  // Counted as "no credit check or personal guarantee", so it needs both.
  const noCreditCheck = !repayable && !CREDIT_WORDING.test(text) && noPersonalGuarantee;

  const matchPercent = reading?.matchFunding?.percent;
  const noMatchFunding = typeof matchPercent === "number" ? matchPercent <= 0 : !MATCH_FUNDING_WORDING.test(text);

  const tradingRules = (reading?.rules ?? [])
    .filter((rule) => rule?.area === "G02" && typeof rule.text === "string")
    .map((rule) => String(rule.text).toLowerCase());
  const minimums = [...text.split(/(?<=[.;!?])\s+|\n+/), ...tradingRules]
    .map((sentence) => minimumTradingMonths(sentence))
    .filter((months): months is number => months != null);
  const minTradingMonths = minimums.length ? Math.max(...minimums) : null;

  return {
    repayable,
    noPersonalGuarantee,
    noCreditCheck,
    noMatchFunding,
    minTradingMonths,
    youngBusinessesOnly: YOUNG_ONLY_WORDING.test(text) || tradingRules.some((rule) => YOUNG_ONLY_WORDING.test(rule)),
    governmentBacked: isGovernmentFunder(grant.funder),
    route: routeFor(grant, repayable),
    quickToApply: estimateGrantEffort({ ...grant, profileCompletion: 100 }).workMinutes <= QUICK_APPLY_MINUTES,
  };
}

export type Circumstance = "poor_credit" | "new_company" | "established_company" | "no_match_funding" | "previous_rejection";

export const CIRCUMSTANCES: Array<{ id: Circumstance; label: string; chip: string }> = [
  { id: "poor_credit", label: "Poor credit", chip: "Poor credit" },
  { id: "new_company", label: "Newly trading", chip: "Company under 2 years" },
  { id: "established_company", label: "Established company", chip: "Company over 3 years" },
  { id: "no_match_funding", label: "No match funding", chip: "No match funding" },
  { id: "previous_rejection", label: "Previously turned down", chip: "Previous rejection" },
];

/** Does this option stay open to someone in this circumstance? */
export function suitsCircumstance(traits: GrantTraits, circumstance: Circumstance): boolean {
  switch (circumstance) {
    case "poor_credit":
      return traits.noCreditCheck;
    case "new_company":
      return traits.minTradingMonths == null || traits.minTradingMonths <= 12;
    case "established_company":
      return !traits.youngBusinessesOnly;
    case "no_match_funding":
      return traits.noMatchFunding;
    case "previous_rejection":
      // A past rejection elsewhere does not bar a new application, so every open option stays open.
      return true;
  }
}

export type RouteCounts = Record<FundingRoute, number>;

export type BlockerCounts = {
  /** Open UK options counted. */
  total: number;
  byCircumstance: Record<Circumstance, { total: number; routes: RouteCounts }>;
  noPersonalGuarantee: number;
  governmentBacked: number;
  noPersonalGuaranteeAndGovernmentBacked: number;
  quickToApply: number;
  /** Quick to apply, no personal guarantee: the lowest-risk, lowest-effort options. */
  quickAndNoPersonalGuarantee: number;
  /** How many of the counted options have had their funder's page read (the rest use the listing). */
  readFromFunderPage: number;
  countedAt: string;
};

const emptyRoutes = (): RouteCounts => ({ grant: 0, finance: 0, support: 0 });

/** Tallies traits into counts. Pure, so it can be tested. */
export function tallyCounts(items: Array<{ traits: GrantTraits; hasReading: boolean }>, countedAt = new Date()): BlockerCounts {
  const byCircumstance = Object.fromEntries(
    CIRCUMSTANCES.map(({ id }) => [id, { total: 0, routes: emptyRoutes() }]),
  ) as BlockerCounts["byCircumstance"];
  let noPersonalGuarantee = 0;
  let governmentBacked = 0;
  let both = 0;
  let quick = 0;
  let quickNoPg = 0;
  let readFromFunderPage = 0;
  for (const { traits, hasReading } of items) {
    for (const { id } of CIRCUMSTANCES) {
      if (!suitsCircumstance(traits, id)) continue;
      byCircumstance[id].total += 1;
      byCircumstance[id].routes[traits.route] += 1;
    }
    if (traits.noPersonalGuarantee) noPersonalGuarantee += 1;
    if (traits.governmentBacked) governmentBacked += 1;
    if (traits.noPersonalGuarantee && traits.governmentBacked) both += 1;
    if (traits.quickToApply) quick += 1;
    if (traits.quickToApply && traits.noPersonalGuarantee) quickNoPg += 1;
    if (hasReading) readFromFunderPage += 1;
  }
  return {
    total: items.length,
    byCircumstance,
    noPersonalGuarantee,
    governmentBacked,
    noPersonalGuaranteeAndGovernmentBacked: both,
    quickToApply: quick,
    quickAndNoPersonalGuarantee: quickNoPg,
    readFromFunderPage,
    countedAt: countedAt.toISOString(),
  };
}

const GRANT_COLUMNS =
  "id,name,funder,amount,deadline,deadlineType,eligibility,description,objectives,regions,funderLocations,applicationUrl,detailUrl,directApplicationUrl,applicationUrlQuality,applicationUrlKind,source,url_status,opportunityType,funderSiteHost";
const PAGE = 500;

type GrantRow = CountableGrant & { id: string; deadline?: string | null; funderLocations?: string[] | null; regions?: string[] | null } & Record<string, unknown>;

export async function countOpenUkOptions(): Promise<BlockerCounts> {
  const supabase = getSupabaseAdmin();
  const grants: GrantRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("Grant").select(GRANT_COLUMNS).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as GrantRow[]) {
      if (!grantMatchesFunderLocations(row.funderLocations ?? [], ["UK"], { grantRegions: row.regions, allowUnknownGrantLocation: false })) continue;
      if (!isGrantRecommendableNow(row as Parameters<typeof isGrantRecommendableNow>[0])) continue;
      grants.push(row);
    }
    if (!data || data.length < PAGE) break;
  }

  const readings = new Map<string, ReadingTerms>();
  const ids = grants.map((grant) => grant.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("grant_ai_intelligence")
      .select("grant_id, extracted_criteria")
      .in("grant_id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const reading = (row.extracted_criteria as { fitReading?: { terms?: ReadingTerms; rules?: NonNullable<ReadingTerms>["rules"] } } | null)?.fitReading;
      if (reading) readings.set(String(row.grant_id), { ...(reading.terms ?? {}), rules: reading.rules ?? [] });
    }
  }

  // One programme listed twice (two sources, two rounds) is one option: count it once, keeping
  // the copy whose funder page has been read.
  const distinct = collapseDuplicates(grants, (group) => {
    const read = group.filter((grant) => readings.has(grant.id));
    return preferredRecord(read.length > 0 ? read : group);
  });
  return tallyCounts(distinct.map((grant) => ({ traits: grantTraits(grant, readings.get(grant.id) ?? null), hasReading: readings.has(grant.id) })));
}

/** Counted at most once a day; the pages show the date they were counted. */
export const getBlockerCounts = unstable_cache(countOpenUkOptions, ["blocker-counts-v2"], { revalidate: 60 * 60 * 24 });
