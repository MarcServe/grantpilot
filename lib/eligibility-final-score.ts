import type { EligibilityResult } from "@/lib/claude";
import { applyEligibilityScoreGuards } from "@/lib/eligibility-score-guards";
import {
  confirmedEligibilityFactsToText,
  eligibilityFactsToText,
} from "@/lib/eligibility-facts";
import {
  applyOutcomeScoreAdjustment,
  type OutcomeLearningAdvisory,
} from "@/lib/outcome-learning";

export type EligibilityAssessmentLike = {
  score?: number | null;
  confidence?: number | null;
  decision?: string | null;
  summary?: string | null;
  reason?: string | null;
  reasons?: string[] | null;
  missing?: string[] | null;
  met?: string[] | null;
  missing_criteria?: string[] | null;
  improvementPlan?: EligibilityResult["improvementPlan"] | null;
  improvement_plan?: EligibilityResult["improvementPlan"] | null;
  scoring_source?: string | null;
};

export type EligibilityGuardGrant = {
  name?: string | null;
  deadline?: string | Date | null;
  url_status?: string | null;
  urlStatus?: string | null;
  eligibility?: string | null;
  description?: string | null;
  objectives?: string | null;
  applicantTypes?: string[];
  sectors?: string[];
  regions?: string[];
  amount?: number | null;
  applicantMaxAmount?: number | null;
  fundingValueType?: string | null;
};

function numberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function profileForEligibilityGuards(profile: Record<string, unknown>) {
  return {
    businessName: String(profile.businessName ?? profile.business_name ?? ""),
    description: String(profile.description ?? ""),
    missionStatement: String(
      profile.missionStatement ?? profile.mission_statement ?? "",
    ),
    fundingDetails: String(
      profile.fundingDetails ?? profile.funding_details ?? "",
    ),
    location: String(profile.location ?? ""),
    partnerOrganisations: String(profile.partnerOrganisations ?? profile.partner_organisations ?? "") || null,
    collaborationDetails: String(profile.collaborationDetails ?? profile.collaboration_details ?? "") || null,
    fundingMin: numberOrNull(profile.fundingMin ?? profile.funding_min),
    fundingMax: numberOrNull(profile.fundingMax ?? profile.funding_max),
    sector: String(profile.sector ?? ""),
    fundingPurposes: Array.isArray(profile.fundingPurposes)
      ? (profile.fundingPurposes as string[])
      : Array.isArray(profile.funding_purposes)
        ? (profile.funding_purposes as string[])
        : [],
    fundingUrgency:
      String(profile.fundingUrgency ?? profile.funding_urgency ?? "") || null,
    fundingPosition:
      String(profile.fundingPosition ?? profile.funding_position ?? "") || null,
    documentReadiness:
      String(profile.documentReadiness ?? profile.document_readiness ?? "") ||
      null,
    businessType:
      String(profile.businessType ?? profile.business_type ?? "") || null,
    legalStructure:
      String(profile.legalStructure ?? profile.legal_structure ?? "") || null,
    businessStage:
      String(profile.businessStage ?? profile.business_stage ?? "") || null,
    businessSizeBand:
      String(profile.businessSizeBand ?? profile.business_size_band ?? "") ||
      null,
    expectedEmployeeGrowth:
      String(
        profile.expectedEmployeeGrowth ??
          profile.expected_employee_growth ??
          "",
      ) || null,
    coFundingCapacity:
      String(profile.coFundingCapacity ?? profile.co_funding_capacity ?? "") ||
      null,
    reimbursementReadiness:
      String(
        profile.reimbursementReadiness ?? profile.reimbursement_readiness ?? "",
      ) || null,
    coFundingAvailable:
      String(
        profile.coFundingAvailable ?? profile.co_funding_available ?? "",
      ) || null,
    matchFundingDetails:
      String(
        profile.matchFundingDetails ?? profile.match_funding_details ?? "",
      ) || null,
    previousGrantHistory:
      String(
        profile.previousGrantHistory ?? profile.previous_grant_history ?? "",
      ) || null,
    eligibilityFactsText: eligibilityFactsToText(
      profile.eligibilityFacts ?? profile.eligibility_facts,
      16,
    ),
    confirmedEligibilityFactsText: confirmedEligibilityFactsToText(
      profile.eligibilityFacts ?? profile.eligibility_facts,
      16,
    ),
    employeeCount:
      profile.employeeCount != null
        ? Number(profile.employeeCount)
        : profile.employee_count != null
          ? Number(profile.employee_count)
          : null,
    annualRevenue:
      profile.annualRevenue != null
        ? Number(profile.annualRevenue)
        : profile.annual_revenue != null
          ? Number(profile.annual_revenue)
          : null,
    incorporationDate:
      String(profile.incorporationDate ?? profile.incorporation_date ?? "") ||
      null,
    tradingStartDate:
      String(profile.tradingStartDate ?? profile.trading_start_date ?? "") ||
      null,
    previousGrantExperience:
      String(
        profile.previousGrantExperience ??
          profile.previous_grant_experience ??
          "",
      ) || null,
    yearEstablished:
      profile.yearEstablished != null
        ? Number(profile.yearEstablished)
        : profile.year_established != null
          ? Number(profile.year_established)
          : null,
  };
}

export function resolveScoringSource(
  assessment: EligibilityAssessmentLike,
): string {
  return (
    assessment.scoring_source ??
    (assessment.summary?.startsWith("Preliminary fit") ? "heuristic" : "openai")
  );
}

function normaliseDecision(
  value: string | null | undefined,
  score: number,
): EligibilityResult["decision"] {
  if (value === "likely_eligible" || value === "review" || value === "unlikely")
    return value;
  if (score >= 70) return "likely_eligible";
  if (score >= 40) return "review";
  return "unlikely";
}

export function finaliseEligibilityAssessment(
  profile: Record<string, unknown>,
  grant: EligibilityGuardGrant,
  assessment: EligibilityAssessmentLike,
  outcomeAdvisory: OutcomeLearningAdvisory,
): EligibilityResult {
  const rawScore = Number(assessment.score ?? assessment.confidence ?? 0);
  const safeScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, rawScore))
    : 0;
  const scoringSource = resolveScoringSource(assessment);
  // Heuristic scores stay below 70. Keyword-based intelligence scores stay below "Strong" (85),
  // including ones stored before that rule existed: only the full AI assessment can award 85+.
  const baseScore =
    scoringSource === "heuristic"
      ? Math.min(safeScore, 69)
      : scoringSource === "intelligence"
        ? Math.min(safeScore, 84)
        : safeScore;
  const improvementPlan =
    assessment.improvement_plan ?? assessment.improvementPlan ?? undefined;
  const missing = assessment.missing ?? assessment.missing_criteria ?? [];

  return applyOutcomeScoreAdjustment(
    applyEligibilityScoreGuards(profileForEligibilityGuards(profile), grant, {
      decision: normaliseDecision(assessment.decision, baseScore),
      reason: assessment.reason ?? assessment.summary ?? "",
      confidence: baseScore,
      score: baseScore,
      summary: assessment.summary ?? undefined,
      reasons: assessment.reasons ?? [],
      improvementPlan,
      met: assessment.met ?? [],
      missing,
      winProbability: baseScore,
      evidenceStrength:
        baseScore >= 80 ? "strong" : baseScore >= 55 ? "medium" : "weak",
    }),
    outcomeAdvisory,
  );
}

export function finalEligibilityScore(result: EligibilityResult): number {
  const score = Number(result.score ?? result.confidence ?? 0);
  return Number.isFinite(score)
    ? Math.max(0, Math.min(100, Math.round(score)))
    : 0;
}
