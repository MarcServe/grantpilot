import { shouldRecoverDeepScore } from "@/lib/deep-score-recovery";
import { getEligibilityDecision } from "@/lib/claude";
import {
  grantContentHashForEligibility,
  profileHashForEligibility,
  touchEligibilityAiCaches,
} from "@/lib/eligibility-ai-cache";
import { finalEligibilityScore, finaliseEligibilityAssessment } from "@/lib/eligibility-final-score";
import { isGrantRecommendableNow, verifyGrantActionable } from "@/lib/grant-actionability";
import { buildFundingOutcomeSignals, deriveOutcomeLearningAdvisory } from "@/lib/outcome-learning";
import { isFreeTrialActive, resolveEffectivePlanForOrg, type PlanAccessSource } from "@/lib/plan-features";
import { PLAN_RANK } from "@/lib/plans";
import { getSupabaseAdmin } from "@/lib/supabase";
import { grantMatchesFunderLocations, inferFunderLocationsFromProfile } from "@/lib/constants";
import { preFilterGrants } from "@/lib/heuristic-scorer";
import { grantIntelligenceFromDb, isReadyGrantIntelligence, type GrantIntelligenceDbRow } from "@/lib/grant-intelligence-schema";
import { matchProfileToGrantIntelligence } from "@/lib/grant-intelligence-match";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

type ProfileRow = Record<string, unknown> & {
  id?: string;
  organisationId?: string | null;
  organisation_id?: string | null;
};

type GrantRow = {
  id: string;
  name: string;
  funder: string;
  amount?: number | null;
  deadline?: string | null;
  applicationUrl?: string | null;
  createdAt?: string | null;
  eligibility: string;
  description?: string | null;
  objectives?: string | null;
  applicantTypes?: string[] | null;
  sectors?: string[] | null;
  regions?: string[] | null;
  funderLocations?: string[] | null;
  url_status?: string | null;
};

type DeepQueueRow = {
  id: string;
  organisation_id: string;
  profile_id: string;
  grant_id: string;
  heuristic_score: number | null;
  attempts: number | null;
  priority?: number | null;
  created_at?: string | null;
};

type OrganisationPlanRow = PlanAccessSource & {
  id?: string;
  name?: string | null;
};

export type DeepScoreCandidate = {
  grant: GrantRow;
  heuristicScore: number;
  reason?: string | null;
  source?: string | null;
};

type PreliminaryAssessmentRow = {
  organisation_id: string | null;
  profile_id: string | null;
  grant_id: string | null;
  score: number | null;
  scoring_source?: string | null;
  updated_at?: string | null;
};

function positiveIntFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export const DEEP_SCORE_BATCH_SIZE = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_QUEUE_BATCH_SIZE", 50);
const MIN_DEEP_SCORE_PROFILE_COMPLETION = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_MIN_PROFILE_COMPLETION", 50);
const MAX_QUEUE_SCAN_LIMIT = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_QUEUE_SCAN_LIMIT", 10000);
const FRESH_DEEP_SCORE_WINDOW_DAYS = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_FRESH_DAYS", 31);
const FRESH_DEEP_SCORE_PRIORITY_BONUS = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_FRESH_PRIORITY_BONUS", 500);
const FRESH_DEEP_SCORE_RECENCY_BONUS = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_RECENCY_BONUS", 300);
const STALE_RUNNING_LOCK_MINUTES = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_STALE_LOCK_MINUTES", 20);
const QUEUE_LOOKUP_BATCH_SIZE = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_QUEUE_LOOKUP_BATCH_SIZE", 50);
const QUEUE_INSERT_BATCH_SIZE = positiveIntFromEnv("ELIGIBILITY_DEEP_SCORE_QUEUE_INSERT_BATCH_SIZE", 10);
export const PROFILE_BACKFILL_CANDIDATE_LIMIT = positiveIntFromEnv("ELIGIBILITY_PROFILE_BACKFILL_CANDIDATE_LIMIT", 300);
export const PROFILE_BACKFILL_PROCESS_LIMIT = positiveIntFromEnv("ELIGIBILITY_PROFILE_BACKFILL_PROCESS_LIMIT", 50);
const PROFILE_BACKFILL_SCAN_LIMIT = positiveIntFromEnv("ELIGIBILITY_PROFILE_BACKFILL_SCAN_LIMIT", 2500);
const PROFILE_BACKFILL_MIN_HEURISTIC_SCORE = positiveIntFromEnv("ELIGIBILITY_PROFILE_BACKFILL_MIN_HEURISTIC_SCORE", 30);
export const PROFILE_BOOTSTRAP_MIN_INTELLIGENCE_SCORE = positiveIntFromEnv("ELIGIBILITY_PROFILE_BOOTSTRAP_MIN_INTELLIGENCE_SCORE", 40);
const PROFILE_BOOTSTRAP_INTELLIGENCE_SCAN_LIMIT = positiveIntFromEnv("ELIGIBILITY_PROFILE_BOOTSTRAP_INTELLIGENCE_SCAN_LIMIT", 5000);
const PROFILE_BOOTSTRAP_INTELLIGENCE_PAGE_SIZE = 1000;
const FRESH_PROFILE_BACKFILL_PROFILE_SCAN_LIMIT = positiveIntFromEnv("ELIGIBILITY_FRESH_BACKFILL_PROFILE_SCAN_LIMIT", 1000);
const FRESH_PROFILE_BACKFILL_PROFILE_LIMIT = positiveIntFromEnv("ELIGIBILITY_FRESH_BACKFILL_PROFILE_LIMIT", 250);
const FRESH_PROFILE_BACKFILL_GRANT_LIMIT = positiveIntFromEnv("ELIGIBILITY_FRESH_BACKFILL_GRANT_LIMIT", 150);
const FRESH_PROFILE_BACKFILL_CANDIDATE_LIMIT = positiveIntFromEnv("ELIGIBILITY_FRESH_BACKFILL_CANDIDATE_LIMIT", 30);
const GRANT_BACKFILL_SELECT =
  "id, name, funder, amount, deadline, applicationUrl, createdAt, eligibility, description, objectives, applicantTypes, sectors, regions, funderLocations, url_status, source, detailUrl";
const GRANT_INTELLIGENCE_SELECT =
  "grant_id, content_hash, status, model, confidence, reusable_summary, extracted_criteria, eligibility_criteria, hard_gates, applicant_types, sectors, regions, funding_purposes, semantic_tags, measurable_requirements, exclusions, freshness, scoring_hints, reusable_prompt, extraction_error";

function valueAsString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function profileValue(profile: Record<string, unknown>, key: string): unknown {
  return profile[key] ?? profile[key.replace(/([A-Z])/g, "_$1").toLowerCase()];
}

function getProfileCompletionScore(profile: Record<string, unknown> | null | undefined): number {
  if (!profile) return 0;
  const raw = profile.completionScore ?? profile.completion_score;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
}

function hasUsefulProfileIdentity(profile: Record<string, unknown> | null | undefined): boolean {
  if (!profile) return false;
  const businessName = valueAsString(profileValue(profile, "businessName"));
  const sector = valueAsString(profileValue(profile, "sector"));
  const mission = valueAsString(profileValue(profile, "missionStatement"));
  const description = valueAsString(profileValue(profile, "description"));
  const location = valueAsString(profileValue(profile, "location"));
  return businessName.length > 1 && [sector, mission, description, location].some((value) => value.length > 1);
}

function orgPlanPriority(org: OrganisationPlanRow | null | undefined): number | null {
  if (!org) return null;
  const plan = resolveEffectivePlanForOrg(org);
  if (plan === "FREE_TRIAL") return isFreeTrialActive(org) ? 1000 : null;
  return 2000 + PLAN_RANK[plan] * 1000;
}

async function fetchOrganisationPlanRows(
  supabase: SupabaseAdmin,
  orgIds: string[]
): Promise<{ data: OrganisationPlanRow[]; error: Error | null }> {
  if (orgIds.length === 0) return { data: [], error: null };
  const modern = await supabase
    .from("Organisation")
    .select("id, plan, createdAt, communityAccessPlan, communityAccessExpiresAt")
    .in("id", orgIds);
  if (!modern.error) return { data: (modern.data ?? []) as OrganisationPlanRow[], error: null };

  const fallback = await supabase
    .from("Organisation")
    .select("id, plan, createdAt")
    .in("id", orgIds);
  if (fallback.error) return { data: [], error: fallback.error as Error };
  return { data: (fallback.data ?? []) as OrganisationPlanRow[], error: null };
}

async function fetchOrganisationPlanRow(
  supabase: SupabaseAdmin,
  orgId: string
): Promise<{ data: OrganisationPlanRow | null; error: Error | null }> {
  const modern = await supabase
    .from("Organisation")
    .select("id, plan, createdAt, communityAccessPlan, communityAccessExpiresAt")
    .eq("id", orgId)
    .maybeSingle();
  if (!modern.error) return { data: (modern.data as OrganisationPlanRow | null) ?? null, error: null };

  const fallback = await supabase
    .from("Organisation")
    .select("id, plan, createdAt")
    .eq("id", orgId)
    .maybeSingle();
  if (fallback.error) return { data: null, error: fallback.error as Error };
  return { data: (fallback.data as OrganisationPlanRow | null) ?? null, error: null };
}

export function deepScoreProfilePriority(
  profile: Record<string, unknown> | null | undefined,
  org: OrganisationPlanRow | null | undefined
): number | null {
  const completionScore = getProfileCompletionScore(profile);
  if (completionScore < MIN_DEEP_SCORE_PROFILE_COMPLETION) return null;
  if (!hasUsefulProfileIdentity(profile)) return null;

  const planPriority = orgPlanPriority(org);
  if (planPriority == null) return null;
  return planPriority + completionScore;
}

export function profileQualifiesForDeepScoring(
  profile: Record<string, unknown> | null | undefined,
  org: OrganisationPlanRow | null | undefined
): boolean {
  return deepScoreProfilePriority(profile, org) != null;
}

function orgIdFromProfile(profile: ProfileRow): string | null {
  const orgId = profile.organisationId ?? profile.organisation_id;
  return typeof orgId === "string" && orgId.trim() ? orgId.trim() : null;
}

function profileToMatching(profile: Record<string, unknown>) {
  const get = (key: string) => profile[key] ?? profile[key.replace(/([A-Z])/g, "_$1").toLowerCase()];
  return {
    businessName: String(get("businessName") ?? ""),
    sector: String(get("sector") ?? ""),
    missionStatement: String(get("missionStatement") ?? ""),
    description: String(get("description") ?? ""),
    location: String(get("location") ?? ""),
    employeeCount: profile.employeeCount != null ? Number(profile.employeeCount) : (profile.employee_count != null ? Number(profile.employee_count) : null),
    annualRevenue: profile.annualRevenue != null ? Number(profile.annualRevenue) : (profile.annual_revenue != null ? Number(profile.annual_revenue) : null),
    yearEstablished: profile.yearEstablished != null ? Number(profile.yearEstablished) : (profile.year_established != null ? Number(profile.year_established) : null),
    incorporationDate: get("incorporationDate") != null ? String(get("incorporationDate")) : null,
    tradingStartDate: get("tradingStartDate") != null ? String(get("tradingStartDate")) : null,
    expectedEmployeeGrowth: get("expectedEmployeeGrowth") != null ? String(get("expectedEmployeeGrowth")) : null,
    fundingMin: Number(get("fundingMin") ?? get("funding_min") ?? 0),
    fundingMax: Number(get("fundingMax") ?? get("funding_max") ?? 0),
    fundingPurposes: Array.isArray(profile.fundingPurposes) ? profile.fundingPurposes as string[] : (Array.isArray(profile.funding_purposes) ? profile.funding_purposes as string[] : []),
    preferredOpportunityTypes: Array.isArray(get("preferredOpportunityTypes")) ? get("preferredOpportunityTypes") as string[] : [],
    fundingDetails: profile.fundingDetails != null ? String(profile.fundingDetails) : (profile.funding_details != null ? String(profile.funding_details) : null),
    fundingUrgency: get("fundingUrgency") != null ? String(get("fundingUrgency")) : null,
    fundingPosition: get("fundingPosition") != null ? String(get("fundingPosition")) : null,
    documentReadiness: get("documentReadiness") != null ? String(get("documentReadiness")) : null,
    businessType: String(get("businessType") ?? get("business_type") ?? ""),
    legalStructure: String(get("legalStructure") ?? ""),
    businessStage: String(get("businessStage") ?? ""),
    businessSizeBand: String(get("businessSizeBand") ?? ""),
    founderEmploymentStatus: String(get("founderEmploymentStatus") ?? ""),
    localAuthority: String(get("localAuthority") ?? ""),
    areasServed: String(get("areasServed") ?? ""),
    coFundingCapacity: String(get("coFundingCapacity") ?? ""),
    reimbursementReadiness: String(get("reimbursementReadiness") ?? ""),
    coFundingAvailable: get("coFundingAvailable") != null ? String(get("coFundingAvailable")) : null,
    matchFundingDetails: get("matchFundingDetails") != null ? String(get("matchFundingDetails")) : null,
    previousGrantExperience: get("previousGrantExperience") != null ? String(get("previousGrantExperience")) : null,
    previousGrantHistory: get("previousGrantHistory") != null ? String(get("previousGrantHistory")) : null,
    fundingOutcomeSignals: profile.fundingOutcomeSignals != null ? String(profile.fundingOutcomeSignals) : null,
    eligibilityFacts: get("eligibilityFacts") ?? get("eligibility_facts") ?? [],
  };
}

function grantToMatching(grant: GrantRow) {
  return {
    id: grant.id,
    name: grant.name,
    funder: grant.funder,
    amount: grant.amount ?? null,
    eligibility: grant.eligibility,
    description: grant.description ?? null,
    objectives: grant.objectives ?? null,
    applicantTypes: grant.applicantTypes ?? [],
    sectors: grant.sectors ?? [],
    regions: grant.regions ?? [],
  };
}

function trustedEligibilitySource(scoringSource?: string | null): boolean {
  return scoringSource === "openai" || scoringSource === "intelligence";
}

function dateTime(value?: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function isFreshDeepScoreGrant(grant: Pick<GrantRow, "createdAt">): boolean {
  const addedAt = dateTime(grant.createdAt);
  if (!addedAt) return false;
  return addedAt >= Date.now() - FRESH_DEEP_SCORE_WINDOW_DAYS * 86_400_000;
}

function freshDeepScoreRecencyBonus(grant: Pick<GrantRow, "createdAt">): number {
  const addedAt = dateTime(grant.createdAt);
  if (!addedAt) return 0;
  const ageMs = Math.max(0, Date.now() - addedAt);
  const windowMs = FRESH_DEEP_SCORE_WINDOW_DAYS * 86_400_000;
  if (ageMs > windowMs) return 0;
  return Math.round(FRESH_DEEP_SCORE_RECENCY_BONUS * (1 - ageMs / windowMs));
}

function priorityForCandidate(candidate: DeepScoreCandidate): number {
  const score = Math.max(0, Math.min(100, Number(candidate.heuristicScore) || 0));
  const deadline = candidate.grant.deadline ? new Date(candidate.grant.deadline).getTime() : 0;
  const deadlineBonus = Number.isFinite(deadline) && deadline > Date.now() ? 10 : 0;
  const freshnessBonus = isFreshDeepScoreGrant(candidate.grant) ? FRESH_DEEP_SCORE_PRIORITY_BONUS : 0;
  return Math.round(score * 10 + deadlineBonus + freshnessBonus + freshDeepScoreRecencyBonus(candidate.grant));
}

function selectFairRows<T extends { organisation_id: string | null; profile_id: string | null }>(
  rows: T[],
  limit: number
): T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = `${row.organisation_id ?? "unknown"}:${row.profile_id ?? "unknown"}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const selected: T[] = [];
  const queues = Array.from(groups.values());
  while (selected.length < limit && queues.some((group) => group.length > 0)) {
    for (const group of queues) {
      const next = group.shift();
      if (!next) continue;
      selected.push(next);
      if (selected.length >= limit) break;
    }
  }
  return selected;
}

export async function enqueueDeepScoreCandidates(options: {
  supabase?: SupabaseAdmin;
  organisationId: string;
  profileId: string;
  profile: ProfileRow;
  candidates: DeepScoreCandidate[];
  source?: string;
}): Promise<{ requested: number; enqueued: number; error?: string }> {
  const requested = options.candidates.length;
  if (requested === 0) return { requested, enqueued: 0 };

  try {
    const supabase = options.supabase ?? getSupabaseAdmin();
    const orgResult = await fetchOrganisationPlanRow(supabase, options.organisationId);
    if (orgResult.error) throw orgResult.error;

    if (deepScoreProfilePriority(options.profile, orgResult.data as OrganisationPlanRow | null) == null) {
      return { requested, enqueued: 0 };
    }

    const now = new Date().toISOString();
    const rows = options.candidates.map((candidate) => {
      const profileHash = profileHashForEligibility(options.profile);
      const grantContentHash = grantContentHashForEligibility(candidate.grant);
      return {
        organisation_id: options.organisationId,
        profile_id: options.profileId,
        grant_id: candidate.grant.id,
        source: candidate.source ?? options.source ?? "eligibility_refresh",
        status: "pending",
        priority: priorityForCandidate(candidate),
        heuristic_score: Math.min(69, Math.max(0, Math.round(Number(candidate.heuristicScore) || 0))),
        profile_hash: profileHash,
        grant_content_hash: grantContentHash,
        last_error: null,
        updated_at: now,
      };
    });
    const dedupedRowsByKey = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const key = `${row.grant_id}:${row.profile_hash}:${row.grant_content_hash}`;
      const existing = dedupedRowsByKey.get(key);
      if (!existing || row.priority > existing.priority) {
        dedupedRowsByKey.set(key, row);
      }
    }
    const dedupedRows = Array.from(dedupedRowsByKey.values());

    const profileHash = dedupedRows[0]?.profile_hash;
    const grantIds = Array.from(new Set(dedupedRows.map((row) => row.grant_id)));
    const existingRows: Array<{
      id: string;
      last_error: string | null;
      updated_at: string | null;
      grant_id: string;
      profile_hash: string | null;
      grant_content_hash: string | null;
      status: string | null;
    }> = [];
    if (profileHash && grantIds.length > 0) {
      for (let offset = 0; offset < grantIds.length; offset += QUEUE_LOOKUP_BATCH_SIZE) {
        const grantIdBatch = grantIds.slice(offset, offset + QUEUE_LOOKUP_BATCH_SIZE);
        const existingResult = await supabase
          .from("eligibility_deep_score_queue")
          .select("id, grant_id, profile_hash, grant_content_hash, status, last_error, updated_at")
          .eq("organisation_id", options.organisationId)
          .eq("profile_id", options.profileId)
          .eq("profile_hash", profileHash)
          .in("grant_id", grantIdBatch);
        if (existingResult.error) throw existingResult.error;
        existingRows.push(...((existingResult.data ?? []) as typeof existingRows));
      }
    }

    const existingByKey = new Map(
      existingRows.map((row) => [`${row.grant_id}:${row.profile_hash ?? ""}:${row.grant_content_hash ?? ""}`, row])
    );
    const rowsToInsert = dedupedRows.filter((row) => {
      const existing = existingByKey.get(`${row.grant_id}:${row.profile_hash}:${row.grant_content_hash}`);
      return !existing;
    });
    let enqueued = 0;
    // A historical completed/skipped job is not proof the current assessment
    // is still scored. Recover only eligible candidates, using a conditional
    // update so concurrent enqueuers cannot reset running work.
    for (let offset = 0; offset < grantIds.length; offset += QUEUE_LOOKUP_BATCH_SIZE) {
      const assessmentResult = await supabase.from("EligibilityAssessment")
        .select("grant_id, scoring_source")
        .eq("organisation_id", options.organisationId).eq("profile_id", options.profileId)
        .in("grant_id", grantIds.slice(offset, offset + QUEUE_LOOKUP_BATCH_SIZE));
      if (assessmentResult.error) throw assessmentResult.error;
      for (const assessment of assessmentResult.data ?? []) {
        const desired = dedupedRows.find(row => row.grant_id === assessment.grant_id);
        if (!desired) continue;
        const existing = existingByKey.get(`${desired.grant_id}:${desired.profile_hash}:${desired.grant_content_hash}`);
        if (!existing || !shouldRecoverDeepScore(existing, assessment.scoring_source)) continue;
        const recovered = await supabase.from("eligibility_deep_score_queue")
          .update({ status: "pending", attempts: 0, locked_at: null, completed_at: null, last_error: null, updated_at: now })
          .eq("id", existing.id).eq("status", existing.status!).eq("updated_at", existing.updated_at!)
          .select("id");
        if (recovered.error) throw recovered.error;
        enqueued += recovered.data?.length ?? 0;
      }
    }

    for (let offset = 0; offset < rowsToInsert.length; offset += QUEUE_INSERT_BATCH_SIZE) {
      const batch = rowsToInsert.slice(offset, offset + QUEUE_INSERT_BATCH_SIZE);
      const { data, error } = await supabase.from("eligibility_deep_score_queue").insert(batch).select("id");
      if (!error) {
        enqueued += data?.length ?? 0;
        continue;
      }

      if (batch.length === 1) throw error;

      for (const row of batch) {
        const single = await supabase.from("eligibility_deep_score_queue").insert(row).select("id");
        if (single.error) {
          console.warn(
            "[eligibility-deep-score-queue] single-row enqueue skipped:",
            JSON.stringify({
              grantId: row.grant_id,
              source: row.source,
              error: single.error,
            })
          );
          continue;
        }
        enqueued += single.data?.length ?? 0;
      }
    }
    return { requested, enqueued };
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : typeof error === "object" && error
        ? JSON.stringify(error)
        : String(error);
    console.warn("[eligibility-deep-score-queue] enqueue skipped:", message);
    return { requested, enqueued: 0, error: message };
  }
}

function profileToHeuristic(profile: Record<string, unknown>) {
  const get = (key: string) => profile[key] ?? profile[key.replace(/([A-Z])/g, "_$1").toLowerCase()];
  return {
    location: String(get("location") ?? ""),
    sector: String(get("sector") ?? ""),
    fundingMin: Number(get("fundingMin") ?? get("funding_min") ?? 0),
    fundingMax: Number(get("fundingMax") ?? get("funding_max") ?? 0),
    fundingPurposes: Array.isArray(profile.fundingPurposes)
      ? profile.fundingPurposes as string[]
      : (Array.isArray(profile.funding_purposes) ? profile.funding_purposes as string[] : []),
    employeeCount: profile.employeeCount != null
      ? Number(profile.employeeCount)
      : (profile.employee_count != null ? Number(profile.employee_count) : null),
    annualRevenue: profile.annualRevenue != null
      ? Number(profile.annualRevenue)
      : (profile.annual_revenue != null ? Number(profile.annual_revenue) : null),
    yearEstablished: profile.yearEstablished != null
      ? Number(profile.yearEstablished)
      : (profile.year_established != null ? Number(profile.year_established) : null),
    businessType: String(get("businessType") ?? get("business_type") ?? "") || null,
    legalStructure: String(get("legalStructure") ?? "") || null,
    businessStage: String(get("businessStage") ?? "") || null,
    businessSizeBand: String(get("businessSizeBand") ?? "") || null,
    coFundingCapacity: String(get("coFundingCapacity") ?? "") || null,
    reimbursementReadiness: String(get("reimbursementReadiness") ?? "") || null,
    coFundingAvailable: get("coFundingAvailable") != null ? String(get("coFundingAvailable")) : null,
    matchFundingDetails: get("matchFundingDetails") != null ? String(get("matchFundingDetails")) : null,
    eligibilityFactsText: Array.isArray(get("eligibilityFacts"))
      ? JSON.stringify(get("eligibilityFacts"))
      : "",
  };
}

async function fetchReadyGrantIntelligenceRows(
  supabase: SupabaseAdmin,
  limit: number
): Promise<GrantIntelligenceDbRow[]> {
  const rows: GrantIntelligenceDbRow[] = [];
  const pageSize = Math.min(PROFILE_BOOTSTRAP_INTELLIGENCE_PAGE_SIZE, Math.max(1, limit));

  for (let from = 0; from < limit; from += pageSize) {
    const to = Math.min(limit - 1, from + pageSize - 1);
    const { data, error } = await supabase
      .from("grant_ai_intelligence")
      .select(GRANT_INTELLIGENCE_SELECT)
      .eq("status", "ready")
      .order("updated_at", { ascending: false })
      .range(from, to);

    if (error) {
      console.warn("[eligibility-deep-score-queue] grant intelligence bootstrap lookup skipped:", error.message);
      return rows;
    }

    const page = (data ?? []) as GrantIntelligenceDbRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return rows;
}

async function fetchReadyGrantIntelligenceRowsByIds(
  supabase: SupabaseAdmin,
  grantIds: string[]
): Promise<Map<string, GrantIntelligenceDbRow>> {
  const rowsByGrantId = new Map<string, GrantIntelligenceDbRow>();
  const uniqueGrantIds = Array.from(new Set(grantIds.filter(Boolean)));

  for (let offset = 0; offset < uniqueGrantIds.length; offset += QUEUE_LOOKUP_BATCH_SIZE) {
    const batch = uniqueGrantIds.slice(offset, offset + QUEUE_LOOKUP_BATCH_SIZE);
    const { data, error } = await supabase
      .from("grant_ai_intelligence")
      .select(GRANT_INTELLIGENCE_SELECT)
      .eq("status", "ready")
      .in("grant_id", batch);

    if (error) {
      console.warn("[eligibility-deep-score-queue] recent grant intelligence lookup skipped:", error.message);
      continue;
    }

    for (const row of (data ?? []) as GrantIntelligenceDbRow[]) {
      if (row.grant_id && !rowsByGrantId.has(row.grant_id)) {
        rowsByGrantId.set(row.grant_id, row);
      }
    }
  }

  return rowsByGrantId;
}

async function fetchBackfillGrantRowsByIds(
  supabase: SupabaseAdmin,
  grantIds: string[]
): Promise<Map<string, GrantRow>> {
  const grantsById = new Map<string, GrantRow>();
  const uniqueGrantIds = Array.from(new Set(grantIds.filter(Boolean)));

  for (let offset = 0; offset < uniqueGrantIds.length; offset += QUEUE_LOOKUP_BATCH_SIZE) {
    const batch = uniqueGrantIds.slice(offset, offset + QUEUE_LOOKUP_BATCH_SIZE);
    const { data, error } = await supabase
      .from("Grant")
      .select(GRANT_BACKFILL_SELECT)
      .in("id", batch);

    if (error) throw error;

    for (const grant of (data ?? []) as GrantRow[]) {
      grantsById.set(grant.id, grant);
    }
  }

  return grantsById;
}

async function fetchExistingTrustedAssessmentIds(
  supabase: SupabaseAdmin,
  options: {
    organisationId: string;
    profileId: string;
    grantIds: string[];
  }
): Promise<Set<string>> {
  const trusted = new Set<string>();
  for (let offset = 0; offset < options.grantIds.length; offset += QUEUE_LOOKUP_BATCH_SIZE) {
    const batch = options.grantIds.slice(offset, offset + QUEUE_LOOKUP_BATCH_SIZE);
    const { data, error } = await supabase
      .from("EligibilityAssessment")
      .select("grant_id, scoring_source")
      .eq("organisation_id", options.organisationId)
      .eq("profile_id", options.profileId)
      .in("grant_id", batch);
    if (error) throw error;
    for (const row of (data ?? []) as Array<{ grant_id?: string | null; scoring_source?: string | null }>) {
      if (row.grant_id && trustedEligibilitySource(row.scoring_source)) trusted.add(row.grant_id);
    }
  }
  return trusted;
}

function grantPreFilterInput(grant: GrantRow) {
  return {
    id: grant.id,
    amount: grant.amount,
    deadline: grant.deadline,
    eligibility: grant.eligibility,
    sectors: grant.sectors ?? [],
    regions: grant.regions ?? [],
    applicantTypes: grant.applicantTypes ?? [],
    description: grant.description,
    objectives: grant.objectives,
  };
}

type FreshBackfillProfile = {
  organisationId: string;
  profileId: string;
  profile: ProfileRow;
  priority: number;
  updatedAt: number;
};

function profileUpdatedAt(profile: Record<string, unknown>): number {
  return dateTime(valueAsString(profile.updatedAt ?? profile.updated_at));
}

export async function enqueueFreshGrantBackfillForEligibleProfiles(options?: {
  supabase?: SupabaseAdmin;
  source?: string;
  profileScanLimit?: number;
  profileLimit?: number;
  grantLimit?: number;
  candidateLimitPerProfile?: number;
  minScore?: number;
}): Promise<{
  profilesScanned: number;
  profilesEligible: number;
  profilesProcessed: number;
  grantsScanned: number;
  actionableGrants: number;
  intelligenceReady: number;
  candidatesMatched: number;
  requested: number;
  enqueued: number;
  errors: string[];
}> {
  const supabase = options?.supabase ?? getSupabaseAdmin();
  const source = options?.source ?? "fresh_grant_backfill";
  const profileScanLimit = Math.max(1, Math.min(5000, options?.profileScanLimit ?? FRESH_PROFILE_BACKFILL_PROFILE_SCAN_LIMIT));
  const profileLimit = Math.max(1, Math.min(profileScanLimit, options?.profileLimit ?? FRESH_PROFILE_BACKFILL_PROFILE_LIMIT));
  const grantLimit = Math.max(1, Math.min(1000, options?.grantLimit ?? FRESH_PROFILE_BACKFILL_GRANT_LIMIT));
  const candidateLimitPerProfile = Math.max(1, Math.min(100, options?.candidateLimitPerProfile ?? FRESH_PROFILE_BACKFILL_CANDIDATE_LIMIT));
  const minScore = Math.max(0, Math.min(100, options?.minScore ?? PROFILE_BOOTSTRAP_MIN_INTELLIGENCE_SCORE));
  const cutoff = new Date(Date.now() - FRESH_DEEP_SCORE_WINDOW_DAYS * 86_400_000).toISOString();
  const errors: string[] = [];

  try {
    const [{ data: grantsData, error: grantsError }, { data: profilesData, error: profilesError }] = await Promise.all([
      supabase
        .from("Grant")
        .select(GRANT_BACKFILL_SELECT)
        .gte("createdAt", cutoff)
        .order("createdAt", { ascending: false })
        .limit(grantLimit),
      supabase
        .from("BusinessProfile")
        .select("*")
        .gte("completionScore", MIN_DEEP_SCORE_PROFILE_COMPLETION)
        .limit(profileScanLimit),
    ]);

    if (grantsError) throw grantsError;
    if (profilesError) throw profilesError;

    const recentGrants = (grantsData ?? []) as GrantRow[];
    const actionableGrants = recentGrants.filter((grant) => isGrantRecommendableNow(grant));
    if (actionableGrants.length === 0) {
      return {
        profilesScanned: (profilesData ?? []).length,
        profilesEligible: 0,
        profilesProcessed: 0,
        grantsScanned: recentGrants.length,
        actionableGrants: 0,
        intelligenceReady: 0,
        candidatesMatched: 0,
        requested: 0,
        enqueued: 0,
        errors,
      };
    }

    const intelligenceByGrantId = await fetchReadyGrantIntelligenceRowsByIds(
      supabase,
      actionableGrants.map((grant) => grant.id)
    );

    const profiles = (profilesData ?? []) as ProfileRow[];
    const orgIds = Array.from(new Set(profiles.map((profile) => orgIdFromProfile(profile)).filter(Boolean))) as string[];
    const orgsResult = await fetchOrganisationPlanRows(supabase, orgIds);
    if (orgsResult.error) throw orgsResult.error;
    const orgsById = new Map(((orgsResult.data ?? []) as OrganisationPlanRow[]).map((org) => [String(org.id), org]));

    const eligibleProfiles: FreshBackfillProfile[] = profiles
      .map((profile) => {
        const organisationId = orgIdFromProfile(profile);
        if (!organisationId || !profile.id) return null;
        const priority = deepScoreProfilePriority(profile, orgsById.get(organisationId));
        if (priority == null) return null;
        return {
          organisationId,
          profileId: String(profile.id),
          profile,
          priority,
          updatedAt: profileUpdatedAt(profile),
        };
      })
      .filter((profile): profile is FreshBackfillProfile => profile != null)
      .sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        return b.updatedAt - a.updatedAt;
      });

    const selectedProfiles = eligibleProfiles.slice(0, profileLimit);
    let candidatesMatched = 0;
    let requested = 0;
    let enqueued = 0;

    type RankedCandidate = DeepScoreCandidate & {
      _createdAt: number;
      _score: number;
      _sourceRank: number;
    };

    for (const profileInfo of selectedProfiles) {
      const userFunderLocations = inferFunderLocationsFromProfile(profileInfo.profile as {
        funderLocations?: string[] | null;
        location?: string | null;
        country?: string | null;
        region?: string | null;
      });
      const locationMatched = actionableGrants.filter((grant) =>
        grantMatchesFunderLocations(grant.funderLocations ?? undefined, userFunderLocations, { grantRegions: grant.regions })
      );
      if (locationMatched.length === 0) continue;

      const intelligenceCandidates: RankedCandidate[] = [];
      const noIntelligenceGrants: GrantRow[] = [];
      for (const grant of locationMatched) {
        const intelligenceRow = intelligenceByGrantId.get(grant.id);
        if (!intelligenceRow) {
          noIntelligenceGrants.push(grant);
          continue;
        }

        const intelligence = grantIntelligenceFromDb(intelligenceRow);
        if (!isReadyGrantIntelligence(intelligence)) continue;

        const match = matchProfileToGrantIntelligence(profileInfo.profile, grant, intelligence);
        if (match.score < minScore) continue;
        intelligenceCandidates.push({
          grant,
          heuristicScore: match.score,
          reason: match.reason,
          source: `${source}.grant_intelligence`,
          _createdAt: dateTime(grant.createdAt),
          _score: match.score,
          _sourceRank: 0,
        });
      }

      const noIntelligenceById = new Map(noIntelligenceGrants.map((grant) => [grant.id, grant]));
      const fallbackCandidates: RankedCandidate[] = preFilterGrants(
        profileToHeuristic(profileInfo.profile),
        noIntelligenceGrants.map(grantPreFilterInput)
      )
        .filter((result) => result.score >= minScore)
        .map((result): RankedCandidate | null => {
          const grant = noIntelligenceById.get(result.grantId);
          if (!grant) return null;
          return {
            grant,
            heuristicScore: result.score,
            reason: result.reasons.join("; "),
            source: `${source}.recent_no_intelligence`,
            _createdAt: dateTime(grant.createdAt),
            _score: result.score,
            _sourceRank: 1,
          };
        })
        .filter((candidate): candidate is RankedCandidate => candidate != null);

      const combinedCandidates = [...intelligenceCandidates, ...fallbackCandidates];
      if (combinedCandidates.length === 0) continue;

      const candidateGrantIds = Array.from(new Set(combinedCandidates.map((candidate) => candidate.grant.id)));
      let trustedIds = new Set<string>();
      try {
        trustedIds = await fetchExistingTrustedAssessmentIds(supabase, {
          organisationId: profileInfo.organisationId,
          profileId: profileInfo.profileId,
          grantIds: candidateGrantIds,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(message);
        continue;
      }

      const dedupedByGrantId = new Map<string, RankedCandidate>();
      for (const candidate of combinedCandidates) {
        if (trustedIds.has(candidate.grant.id)) continue;
        const existing = dedupedByGrantId.get(candidate.grant.id);
        if (
          !existing ||
          candidate._createdAt > existing._createdAt ||
          (candidate._createdAt === existing._createdAt && candidate._sourceRank < existing._sourceRank) ||
          (candidate._createdAt === existing._createdAt && candidate._sourceRank === existing._sourceRank && candidate._score > existing._score)
        ) {
          dedupedByGrantId.set(candidate.grant.id, candidate);
        }
      }

      const candidates = Array.from(dedupedByGrantId.values())
        .sort((a, b) => {
          if (b._createdAt !== a._createdAt) return b._createdAt - a._createdAt;
          if (a._sourceRank !== b._sourceRank) return a._sourceRank - b._sourceRank;
          return b._score - a._score;
        })
        .slice(0, candidateLimitPerProfile)
        .map((candidate) => ({
          grant: candidate.grant,
          heuristicScore: candidate.heuristicScore,
          reason: candidate.reason,
          source: candidate.source,
        }));

      candidatesMatched += candidates.length;
      const result = await enqueueDeepScoreCandidates({
        supabase,
        organisationId: profileInfo.organisationId,
        profileId: profileInfo.profileId,
        profile: profileInfo.profile,
        candidates,
        source,
      });
      requested += result.requested;
      enqueued += result.enqueued;
      if (result.error) errors.push(result.error);
    }

    return {
      profilesScanned: profiles.length,
      profilesEligible: eligibleProfiles.length,
      profilesProcessed: selectedProfiles.length,
      grantsScanned: recentGrants.length,
      actionableGrants: actionableGrants.length,
      intelligenceReady: intelligenceByGrantId.size,
      candidatesMatched,
      requested,
      enqueued,
      errors,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[eligibility-deep-score-queue] fresh grant backfill failed:", message);
    return {
      profilesScanned: 0,
      profilesEligible: 0,
      profilesProcessed: 0,
      grantsScanned: 0,
      actionableGrants: 0,
      intelligenceReady: 0,
      candidatesMatched: 0,
      requested: 0,
      enqueued: 0,
      errors: [message],
    };
  }
}

export async function enqueueRecentGrantsForProfileBackfill(options: {
  supabase?: SupabaseAdmin;
  organisationId: string;
  profileId: string;
  source?: string;
  scanLimit?: number;
  candidateLimit?: number;
  minHeuristicScore?: number;
}): Promise<{
  profileReady: boolean;
  scanned: number;
  actionable: number;
  locationMatched: number;
  heuristicMatched: number;
  intelligenceScanned: number;
  intelligenceActionable: number;
  intelligenceLocationMatched: number;
  intelligenceMatched: number;
  alreadyTrusted: number;
  requested: number;
  enqueued: number;
  error?: string;
}> {
  const supabase = options.supabase ?? getSupabaseAdmin();
  const scanLimit = Math.max(1, Math.min(10000, options.scanLimit ?? PROFILE_BACKFILL_SCAN_LIMIT));
  const intelligenceScanLimit = Math.max(1, Math.min(10000, options.scanLimit ?? PROFILE_BOOTSTRAP_INTELLIGENCE_SCAN_LIMIT));
  const candidateLimit = Math.max(1, Math.min(500, options.candidateLimit ?? PROFILE_BACKFILL_CANDIDATE_LIMIT));
  const minHeuristicScore = Math.max(0, Math.min(100, options.minHeuristicScore ?? PROFILE_BACKFILL_MIN_HEURISTIC_SCORE));
  const minIntelligenceScore = Math.max(PROFILE_BOOTSTRAP_MIN_INTELLIGENCE_SCORE, minHeuristicScore);

  try {
    const [{ data: profile, error: profileError }, orgResult] = await Promise.all([
      supabase
        .from("BusinessProfile")
        .select("*")
        .eq("id", options.profileId)
        .eq("organisationId", options.organisationId)
        .maybeSingle(),
      fetchOrganisationPlanRow(supabase, options.organisationId),
    ]);
    if (profileError) throw profileError;
    if (orgResult.error) throw orgResult.error;

    const profileRow = profile as ProfileRow | null;
    if (!profileRow || deepScoreProfilePriority(profileRow, orgResult.data) == null) {
      return {
        profileReady: false,
        scanned: 0,
        actionable: 0,
        locationMatched: 0,
        heuristicMatched: 0,
        intelligenceScanned: 0,
        intelligenceActionable: 0,
        intelligenceLocationMatched: 0,
        intelligenceMatched: 0,
        alreadyTrusted: 0,
        requested: 0,
        enqueued: 0,
      };
    }

    const userFunderLocations = inferFunderLocationsFromProfile(profileRow as {
      funderLocations?: string[] | null;
      location?: string | null;
      country?: string | null;
      region?: string | null;
    });

    const sourcePrefix = options.source ?? "profile_backfill";
    const intelligenceRows = await fetchReadyGrantIntelligenceRows(supabase, intelligenceScanLimit);
    const intelligenceGrantIds = Array.from(new Set(intelligenceRows.map((row) => row.grant_id).filter(Boolean)));
    const intelligenceGrantsById = await fetchBackfillGrantRowsByIds(supabase, intelligenceGrantIds);
    const intelligenceGrantIdSet = new Set(intelligenceGrantIds);
    let intelligenceActionable = 0;
    let intelligenceLocationMatched = 0;
    let intelligenceMatched = 0;

    type RankedCandidate = DeepScoreCandidate & {
      _createdAt: number;
      _score: number;
      _sourceRank: number;
    };

    const intelligenceCandidates: RankedCandidate[] = [];
    for (const row of intelligenceRows) {
      const grant = intelligenceGrantsById.get(row.grant_id);
      if (!grant) continue;

      const intelligence = grantIntelligenceFromDb(row);
      if (!isReadyGrantIntelligence(intelligence)) continue;
      if (!isGrantRecommendableNow(grant)) continue;
      intelligenceActionable++;

      if (!grantMatchesFunderLocations(grant.funderLocations ?? undefined, userFunderLocations, { grantRegions: grant.regions })) continue;
      intelligenceLocationMatched++;

      const match = matchProfileToGrantIntelligence(profileRow, grant, intelligence);
      if (match.score < minIntelligenceScore) continue;
      intelligenceMatched++;

      intelligenceCandidates.push({
        grant,
        heuristicScore: match.score,
        reason: match.reason,
        source: `${sourcePrefix}.grant_intelligence_bootstrap`,
        _createdAt: dateTime(grant.createdAt),
        _score: match.score,
        _sourceRank: 0,
      });
    }

    const { data: grantsData, error: grantsError } = await supabase
      .from("Grant")
      .select(GRANT_BACKFILL_SELECT)
      .order("createdAt", { ascending: false })
      .limit(scanLimit);
    if (grantsError) throw grantsError;

    const grants = ((grantsData ?? []) as GrantRow[]).filter((grant) => !intelligenceGrantIdSet.has(grant.id));
    const actionable = grants.filter((grant) => isGrantRecommendableNow(grant));
    const locationMatched = actionable.filter((grant) =>
      grantMatchesFunderLocations(grant.funderLocations ?? undefined, userFunderLocations, { grantRegions: grant.regions })
    );

    const heuristicResults = preFilterGrants(
      profileToHeuristic(profileRow),
      locationMatched.map((grant) => ({
        id: grant.id,
        amount: grant.amount,
        deadline: grant.deadline,
        eligibility: grant.eligibility,
        sectors: grant.sectors ?? [],
        regions: grant.regions ?? [],
        applicantTypes: grant.applicantTypes ?? [],
        description: grant.description,
        objectives: grant.objectives,
      }))
    ).filter((result) => result.score >= minHeuristicScore);

    const grantsById = new Map(locationMatched.map((grant) => [grant.id, grant]));
    const fallbackCandidates: RankedCandidate[] = heuristicResults
      .map((result): RankedCandidate | null => {
        const grant = grantsById.get(result.grantId);
        if (!grant) return null;
        return {
          grant,
          heuristicScore: result.score,
          source: `${sourcePrefix}.recent_current`,
          _createdAt: dateTime(grant.createdAt),
          _score: result.score,
          _sourceRank: 1,
        };
      })
      .filter((candidate): candidate is RankedCandidate => candidate != null);

    const combinedCandidates = [...intelligenceCandidates, ...fallbackCandidates];
    const candidateGrantIds = Array.from(new Set(combinedCandidates.map((candidate) => candidate.grant.id)));
    const existingTrustedIds = await fetchExistingTrustedAssessmentIds(supabase, {
      organisationId: options.organisationId,
      profileId: options.profileId,
      grantIds: candidateGrantIds,
    });

    const candidatesByGrantId = new Map<string, RankedCandidate>();
    for (const candidate of combinedCandidates) {
      if (existingTrustedIds.has(candidate.grant.id)) continue;
      const existing = candidatesByGrantId.get(candidate.grant.id);
      if (
        !existing ||
        candidate._sourceRank < existing._sourceRank ||
        (candidate._sourceRank === existing._sourceRank && candidate._score > existing._score)
      ) {
        candidatesByGrantId.set(candidate.grant.id, candidate);
      }
    }

    const candidates = Array.from(candidatesByGrantId.values())
      .sort((a, b) => {
        if (a._sourceRank !== b._sourceRank) return a._sourceRank - b._sourceRank;
        if (b._createdAt !== a._createdAt) return b._createdAt - a._createdAt;
        return b._score - a._score;
      })
      .slice(0, candidateLimit)
      .map((candidate) => ({
        grant: candidate.grant,
        heuristicScore: candidate.heuristicScore,
        reason: candidate.reason,
        source: candidate.source,
      }));

    const enqueue = await enqueueDeepScoreCandidates({
      supabase,
      organisationId: options.organisationId,
      profileId: options.profileId,
      profile: profileRow,
      candidates,
      source: options.source ?? "profile_backfill",
    });

    return {
      profileReady: true,
      scanned: grants.length,
      actionable: actionable.length,
      locationMatched: locationMatched.length,
      heuristicMatched: heuristicResults.length,
      intelligenceScanned: intelligenceRows.length,
      intelligenceActionable,
      intelligenceLocationMatched,
      intelligenceMatched,
      alreadyTrusted: existingTrustedIds.size,
      requested: enqueue.requested,
      enqueued: enqueue.enqueued,
      error: enqueue.error,
    };
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : typeof error === "object" && error
        ? JSON.stringify(error)
        : String(error);
    console.warn("[eligibility-deep-score-queue] profile backfill enqueue failed:", message);
    return {
      profileReady: false,
      scanned: 0,
      actionable: 0,
      locationMatched: 0,
      heuristicMatched: 0,
      intelligenceScanned: 0,
      intelligenceActionable: 0,
      intelligenceLocationMatched: 0,
      intelligenceMatched: 0,
      alreadyTrusted: 0,
      requested: 0,
      enqueued: 0,
      error: message,
    };
  }
}

export async function enqueueExistingHeuristicAssessments(options?: {
  supabase?: SupabaseAdmin;
  limit?: number;
  minScore?: number;
}): Promise<{ scanned: number; enqueued: number; error?: string }> {
  try {
    const supabase = options?.supabase ?? getSupabaseAdmin();
    const limit = Math.max(1, Math.min(1000, options?.limit ?? 500));
    const minScore = Math.max(0, Math.min(100, options?.minScore ?? 40));
    const scanLimit = Math.max(limit, Math.min(MAX_QUEUE_SCAN_LIMIT, limit * 20));
    const scannedAssessments: PreliminaryAssessmentRow[] = [];
    const pageSize = Math.min(1000, scanLimit);

    for (let from = 0; from < scanLimit; from += pageSize) {
      const to = Math.min(scanLimit - 1, from + pageSize - 1);
      const { data, error } = await supabase
        .from("EligibilityAssessment")
        .select("organisation_id, profile_id, grant_id, score, scoring_source, updated_at")
        .in("scoring_source", ["heuristic", "embedding", "intelligence"])
        .gte("score", minScore)
        .order("score", { ascending: false })
        .order("updated_at", { ascending: false })
        .range(from, to);

      if (error) throw error;
      const page = (data ?? []) as PreliminaryAssessmentRow[];
      scannedAssessments.push(...page);
      if (page.length < pageSize) break;
    }

    const profileIds = Array.from(new Set(scannedAssessments.map((row) => row.profile_id).filter(Boolean))) as string[];
    if (profileIds.length === 0) {
      return { scanned: scannedAssessments.length, enqueued: 0 };
    }

    const profilesResult = await supabase.from("BusinessProfile").select("*").in("id", profileIds);
    if (profilesResult.error) throw profilesResult.error;

    const profilesById = new Map(((profilesResult.data ?? []) as ProfileRow[]).map((profile) => [String(profile.id), profile]));
    const orgIds = Array.from(new Set([
      ...scannedAssessments.map((row) => row.organisation_id),
      ...((profilesResult.data ?? []) as ProfileRow[]).map((profile) => orgIdFromProfile(profile)),
    ].filter(Boolean))) as string[];
    const orgsResult = await fetchOrganisationPlanRows(supabase, orgIds);
    if (orgsResult.error) throw orgsResult.error;
    const orgsById = new Map(((orgsResult.data ?? []) as OrganisationPlanRow[]).map((org) => [String(org.id), org]));

    const eligibleAssessments = scannedAssessments
      .map((assessment) => {
        if (!assessment.profile_id || !assessment.grant_id) return null;
        const profile = profilesById.get(assessment.profile_id);
        const orgId = assessment.organisation_id || (profile ? orgIdFromProfile(profile) : null);
        const org = orgId ? orgsById.get(orgId) : null;
        const selectionPriority = deepScoreProfilePriority(profile, org);
        if (selectionPriority == null || !orgId) return null;
        return {
          ...assessment,
          organisation_id: orgId,
          _selectionPriority: selectionPriority,
        };
      })
      .filter((assessment): assessment is NonNullable<typeof assessment> => assessment != null)
      .sort((a, b) => {
        if ((b._selectionPriority ?? 0) !== (a._selectionPriority ?? 0)) {
          return (b._selectionPriority ?? 0) - (a._selectionPriority ?? 0);
        }
        if ((b.score ?? 0) !== (a.score ?? 0)) return (b.score ?? 0) - (a.score ?? 0);
        return new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime();
      });
    const candidateAssessments = selectFairRows(
      eligibleAssessments,
      Math.min(eligibleAssessments.length, Math.max(limit, Math.min(1000, limit * 4)))
    );
    const grantIds = Array.from(new Set(candidateAssessments.map((row) => row.grant_id).filter(Boolean))) as string[];
    if (grantIds.length === 0) {
      return { scanned: scannedAssessments.length, enqueued: 0 };
    }

    const grantsResult = await supabase
      .from("Grant")
      .select("id, name, funder, amount, applicantMaxAmount, fundingValueType, deadline, applicationUrl, createdAt, eligibility, description, objectives, applicantTypes, sectors, regions, url_status, source, detailUrl")
      .in("id", grantIds);
    if (grantsResult.error) throw grantsResult.error;

    const grantsById = new Map(((grantsResult.data ?? []) as GrantRow[]).map((grant) => [grant.id, grant]));
    const actionableAssessments = candidateAssessments
      .map((assessment) => {
        if (!assessment.organisation_id || !assessment.profile_id || !assessment.grant_id) return null;
        const profile = profilesById.get(assessment.profile_id);
        const grant = grantsById.get(assessment.grant_id);
        if (!profile || !grant || !isGrantRecommendableNow(grant)) return null;
        return {
          ...assessment,
          _freshGrant: isFreshDeepScoreGrant(grant),
          _grantCreatedAt: dateTime(grant.createdAt),
        };
      })
      .filter((assessment): assessment is NonNullable<typeof assessment> => assessment != null)
      .sort((a, b) => {
        if (a._freshGrant !== b._freshGrant) return a._freshGrant ? -1 : 1;
        if ((b._grantCreatedAt ?? 0) !== (a._grantCreatedAt ?? 0)) {
          return (b._grantCreatedAt ?? 0) - (a._grantCreatedAt ?? 0);
        }
        if ((b._selectionPriority ?? 0) !== (a._selectionPriority ?? 0)) {
          return (b._selectionPriority ?? 0) - (a._selectionPriority ?? 0);
        }
        if ((b.score ?? 0) !== (a.score ?? 0)) return (b.score ?? 0) - (a.score ?? 0);
        return new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime();
      });
    const assessments = selectFairRows(actionableAssessments, limit);
    const grouped = new Map<string, {
      organisationId: string;
      profileId: string;
      profile: ProfileRow;
      candidates: DeepScoreCandidate[];
    }>();

    for (const assessment of assessments) {
      if (!assessment.organisation_id || !assessment.profile_id || !assessment.grant_id) continue;
      const profile = profilesById.get(assessment.profile_id);
      const grant = grantsById.get(assessment.grant_id);
      if (!profile || !grant) continue;
      const orgId = assessment.organisation_id || orgIdFromProfile(profile);
      if (!orgId) continue;
      const key = `${orgId}:${assessment.profile_id}`;
      const group = grouped.get(key) ?? {
        organisationId: orgId,
        profileId: assessment.profile_id,
        profile,
        candidates: [],
      };
      group.candidates.push({
        grant,
        heuristicScore: Number(assessment.score ?? 0),
        source: assessment.scoring_source ? `${assessment.scoring_source}_backlog` : "preliminary_backlog",
      });
      grouped.set(key, group);
    }

    let enqueued = 0;
    const errors: string[] = [];
    for (const group of grouped.values()) {
      const result = await enqueueDeepScoreCandidates({
        supabase,
        organisationId: group.organisationId,
        profileId: group.profileId,
        profile: group.profile,
        source: "heuristic_backlog",
        candidates: group.candidates,
      });
      enqueued += result.enqueued;
      if (result.error) errors.push(result.error);
    }

    return { scanned: scannedAssessments.length, enqueued, error: errors[0] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[eligibility-deep-score-queue] heuristic enqueue failed:", message);
    return { scanned: 0, enqueued: 0, error: message };
  }
}

async function markQueueRow(
  supabase: SupabaseAdmin,
  id: string,
  values: Record<string, unknown>
): Promise<void> {
  const { error } = await supabase
    .from("eligibility_deep_score_queue")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

async function resetStaleRunningQueueRows(supabase: SupabaseAdmin): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_RUNNING_LOCK_MINUTES * 60_000).toISOString();
  const { error } = await supabase
    .from("eligibility_deep_score_queue")
    .update({
      status: "pending",
      locked_at: null,
      last_error: "Recovered from stale running lock.",
      updated_at: new Date().toISOString(),
    })
    .eq("status", "running")
    .lt("locked_at", cutoff);

  if (error) {
    console.warn("[eligibility-deep-score-queue] stale lock recovery failed:", error.message);
  }
}

function isMissingClaimFunction(error: unknown): boolean {
  const message = error instanceof Error
    ? error.message
    : (typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message)
      : String(error));
  const code = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code)
    : "";
  return code === "PGRST202" || /claim_eligibility_deep_score_queue|function .* does not exist/i.test(message);
}

async function fetchPendingQueueRows(
  supabase: SupabaseAdmin,
  options: {
    scanLimit: number;
    organisationId?: string;
    profileId?: string;
  }
): Promise<DeepQueueRow[]> {
  let query = supabase
    .from("eligibility_deep_score_queue")
    .select("id, organisation_id, profile_id, grant_id, attempts, priority, heuristic_score, created_at")
    .eq("status", "pending")
    .order("priority", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(options.scanLimit);
  if (options.organisationId) query = query.eq("organisation_id", options.organisationId);
  if (options.profileId) query = query.eq("profile_id", options.profileId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as DeepQueueRow[];
}

export async function processEligibilityDeepScoreQueue(options?: {
  supabase?: SupabaseAdmin;
  limit?: number;
  organisationId?: string;
  profileId?: string;
  shardCount?: number;
  shardIndex?: number;
  respectUsageLimits?: boolean;
}): Promise<{
  requested: number;
  completed: number;
  failed: number;
  skipped: number;
  highestScore: number;
  eligible85Plus: number;
}> {
  const supabase = options?.supabase ?? getSupabaseAdmin();
  const limit = Math.max(1, Math.min(100, options?.limit ?? DEEP_SCORE_BATCH_SIZE));
  const respectUsageLimits = options?.respectUsageLimits === true;
  const scanLimit = options?.organisationId || options?.profileId ? limit : Math.max(limit, Math.min(1000, limit * 8));
  const shardCount = Number.isFinite(options?.shardCount) && Number(options?.shardCount) > 1
    ? Math.min(20, Math.floor(Number(options?.shardCount)))
    : undefined;
  const shardIndex = shardCount && Number.isFinite(options?.shardIndex)
    ? Math.max(0, Math.min(shardCount - 1, Math.floor(Number(options?.shardIndex))))
    : undefined;
  const canUseAtomicClaim = !options?.organisationId && !options?.profileId;
  let rowsAreClaimed = false;
  let rawRows: DeepQueueRow[] = [];

  await resetStaleRunningQueueRows(supabase);

  if (canUseAtomicClaim) {
    const { data, error } = await supabase.rpc("claim_eligibility_deep_score_queue", {
      p_limit: scanLimit,
      p_shard_count: shardCount ?? null,
      p_shard_index: shardIndex ?? null,
    });
    if (error) {
      if (!isMissingClaimFunction(error)) throw error;
      console.warn("[eligibility-deep-score-queue] atomic claim function missing; falling back to non-atomic claim");
      rawRows = shardCount && shardIndex != null && shardIndex > 0
        ? []
        : await fetchPendingQueueRows(supabase, { scanLimit });
    } else {
      rawRows = (data ?? []) as DeepQueueRow[];
      rowsAreClaimed = true;
    }
  } else {
    rawRows = await fetchPendingQueueRows(supabase, {
      scanLimit,
      organisationId: options?.organisationId,
      profileId: options?.profileId,
    });
  }

  if (rawRows.length === 0) {
    return { requested: 0, completed: 0, failed: 0, skipped: 0, highestScore: 0, eligible85Plus: 0 };
  }

  const rawProfileIds = Array.from(new Set(rawRows.map((row) => row.profile_id).filter(Boolean)));
  const profilesResult = rawProfileIds.length > 0
    ? await supabase.from("BusinessProfile").select("*").in("id", rawProfileIds)
    : { data: [], error: null };
  if (profilesResult.error) throw profilesResult.error;
  const profilesById = new Map(((profilesResult.data ?? []) as ProfileRow[]).map((profile) => [String(profile.id), profile]));
  const rawOrgIds = Array.from(new Set([
    ...rawRows.map((row) => row.organisation_id),
    ...((profilesResult.data ?? []) as ProfileRow[]).map((profile) => orgIdFromProfile(profile)),
  ].filter(Boolean))) as string[];
  const orgsResult = rawOrgIds.length > 0
    ? await fetchOrganisationPlanRows(supabase, rawOrgIds)
    : { data: [], error: null };
  if (orgsResult.error) throw orgsResult.error;
  const orgsById = new Map(((orgsResult.data ?? []) as OrganisationPlanRow[]).map((org) => [String(org.id), org]));

  const eligibleRows: Array<DeepQueueRow & { _selectionPriority: number }> = [];
  const ineligibleRows: DeepQueueRow[] = [];
  for (const row of rawRows) {
    const profile = profilesById.get(row.profile_id);
    const orgId = row.organisation_id || (profile ? orgIdFromProfile(profile) : null);
    const org = orgId ? orgsById.get(orgId) : null;
    const selectionPriority = deepScoreProfilePriority(profile, org);
    if (selectionPriority == null || !orgId) {
      ineligibleRows.push(row);
      continue;
    }
    eligibleRows.push({ ...row, organisation_id: orgId, _selectionPriority: selectionPriority });
  }

  if (ineligibleRows.length > 0) {
    await supabase
      .from("eligibility_deep_score_queue")
      .update({
        status: "skipped",
        last_error: "Profile is incomplete for platform deep scoring.",
        updated_at: new Date().toISOString(),
      })
      .in("id", ineligibleRows.map((row) => row.id));
  }

  const rows = selectFairRows(
    eligibleRows.sort((a, b) => {
      if (b._selectionPriority !== a._selectionPriority) return b._selectionPriority - a._selectionPriority;
      if ((b.priority ?? 0) !== (a.priority ?? 0)) return (b.priority ?? 0) - (a.priority ?? 0);
      if ((b.heuristic_score ?? 0) !== (a.heuristic_score ?? 0)) return (b.heuristic_score ?? 0) - (a.heuristic_score ?? 0);
      return new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime();
    }),
    limit
  );
  const selectedIds = new Set(rows.map((row) => row.id));
  const unselectedClaimedRows = rowsAreClaimed
    ? eligibleRows.filter((row) => !selectedIds.has(row.id))
    : [];
  if (unselectedClaimedRows.length > 0) {
    await supabase
      .from("eligibility_deep_score_queue")
      .update({
        status: "pending",
        locked_at: null,
        updated_at: new Date().toISOString(),
      })
      .in("id", unselectedClaimedRows.map((row) => row.id));
  }
  if (rows.length === 0) {
    return {
      requested: 0,
      completed: 0,
      failed: 0,
      skipped: ineligibleRows.length,
      highestScore: 0,
      eligible85Plus: 0,
    };
  }

  const ids = rows.map((row) => row.id);
  if (!rowsAreClaimed) {
    await supabase
      .from("eligibility_deep_score_queue")
      .update({ status: "running", locked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .in("id", ids);
  }

  const profileIds = Array.from(new Set(rows.map((row) => row.profile_id)));
  const grantIds = Array.from(new Set(rows.map((row) => row.grant_id)));
  const [selectedProfilesResult, grantsResult] = await Promise.all([
    supabase.from("BusinessProfile").select("*").in("id", profileIds),
    supabase
      .from("Grant")
      .select("id, name, funder, amount, applicantMaxAmount, fundingValueType, deadline, applicationUrl, createdAt, eligibility, description, objectives, applicantTypes, sectors, regions, url_status, source, detailUrl")
      .in("id", grantIds),
  ]);
  if (selectedProfilesResult.error) throw selectedProfilesResult.error;
  if (grantsResult.error) throw grantsResult.error;

  const selectedProfilesById = new Map(((selectedProfilesResult.data ?? []) as ProfileRow[]).map((profile) => [String(profile.id), profile]));
  const grantsById = new Map(((grantsResult.data ?? []) as GrantRow[]).map((grant) => [grant.id, grant]));
  const outcomeCache = new Map<string, ReturnType<typeof deriveOutcomeLearningAdvisory>>();
  let completed = 0;
  let failed = 0;
  let skipped = ineligibleRows.length;
  let highestScore = 0;
  let eligible85Plus = 0;

  for (const row of rows) {
    try {
      const profile = selectedProfilesById.get(row.profile_id);
      const grant = grantsById.get(row.grant_id);
      if (!profile || !grant) {
        skipped++;
        await markQueueRow(supabase, row.id, { status: "skipped", last_error: "Missing profile or grant row." });
        continue;
      }

      const actionability = await verifyGrantActionable(grant, { supabase });
      if (!actionability.usable) {
        skipped++;
        await markQueueRow(supabase, row.id, {
          status: "skipped",
          last_error: actionability.message ?? actionability.reason ?? "Grant is not actionable.",
        });
        continue;
      }

      if (respectUsageLimits) {
        const { checkUsageLimit } = await import("@/lib/plan-check");
        const usage = await checkUsageLimit(row.organisation_id, "match");
        if (!usage.allowed) {
          skipped++;
          await markQueueRow(supabase, row.id, {
            status: "skipped",
            last_error: "Monthly match quota reached for this organisation.",
          });
          continue;
        }
      }

      await touchEligibilityAiCaches(profile, grant);
      const result = await getEligibilityDecision(profileToMatching(profile), grantToMatching(grant));
      let outcomeAdvisory = outcomeCache.get(row.profile_id);
      if (!outcomeAdvisory) {
        const { data: outcomeRows } = await supabase
          .from("ApplicationOutcome")
          .select("outcome, awardedAmount, funderFeedback, learningNotes, Grant(name, funder)")
          .eq("organisationId", row.organisation_id)
          .eq("profileId", row.profile_id)
          .order("reportedAt", { ascending: false })
          .limit(8);
        buildFundingOutcomeSignals(outcomeRows ?? []);
        outcomeAdvisory = deriveOutcomeLearningAdvisory(outcomeRows ?? []);
        outcomeCache.set(row.profile_id, outcomeAdvisory);
      }

      const adjustedResult = finaliseEligibilityAssessment(
        profile,
        {
          ...grant,
          applicantTypes: grant.applicantTypes ?? undefined,
          sectors: grant.sectors ?? [],
          regions: grant.regions ?? [],
        },
        result,
        outcomeAdvisory
      );
      const score = finalEligibilityScore(adjustedResult);
      const { error: upsertError } = await supabase.from("EligibilityAssessment").upsert(
        {
          organisation_id: row.organisation_id,
          profile_id: row.profile_id,
          grant_id: row.grant_id,
          score,
          decision: adjustedResult.decision,
          summary: adjustedResult.summary ?? adjustedResult.reason ?? undefined,
          reasons: adjustedResult.reasons ?? [],
          alignment: adjustedResult.alignment ?? null,
          improvement_plan: adjustedResult.improvementPlan ?? null,
          met_criteria: adjustedResult.met ?? [],
          missing_criteria: adjustedResult.missing ?? [],
          scoring_source: "openai",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organisation_id,profile_id,grant_id" }
      );
      if (upsertError) throw upsertError;

      if (respectUsageLimits) {
        // Kept as an opt-in escape hatch for any future user-triggered queue runner.
        // Admin and scheduled deep scoring are platform maintenance, so they do not
        // consume a customer's monthly match allowance.
        const { recordUsage } = await import("@/lib/plan-check");
        await recordUsage(row.organisation_id, "match").catch((error) =>
          console.warn("[eligibility-deep-score-queue] usage record failed:", error instanceof Error ? error.message : String(error))
        );
      }
      completed++;
      highestScore = Math.max(highestScore, score);
      if (score >= 85 && adjustedResult.decision === "likely_eligible") eligible85Plus++;
      await markQueueRow(supabase, row.id, {
        status: "completed",
        completed_at: new Date().toISOString(),
        full_score: score,
        full_decision: adjustedResult.decision,
        last_error: null,
      });
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : String(error);
      await markQueueRow(supabase, row.id, {
        status: "failed",
        attempts: (row.attempts ?? 0) + 1,
        last_error: message.slice(0, 1000),
      });
    }
  }

  return {
    requested: rows.length,
    completed,
    failed,
    skipped,
    highestScore,
    eligible85Plus,
  };
}
