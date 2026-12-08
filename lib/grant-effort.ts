import { describeApplication, listKinds, type ApplicationDocumentKind, type ApplicationShape } from "@/lib/application-documents";

export type GrantEffortBand = "Quick win" | "Standard" | "Heavy" | "Strategic";
export type GrantRoatLabel = "Excellent" | "Good" | "Medium" | "Low";
export type GrantPriorityLabel = "Apply today" | "Review this week" | "Build readiness first" | "Lower priority";
export type GrantApplicationPathway = "Quick form" | "Standard" | "Heavy" | "Strategic";
export type GrantRecommendationCategory =
  | "Best first"
  | "Good first application"
  | "Growth opportunity"
  | "Strategic opportunity"
  | "Build readiness first";

export interface GrantEffortInput {
  amount?: number | null;
  /** Who runs the grant and where it is applied for: scored competitions take days, whatever the listing says. */
  name?: string | null;
  funder?: string | null;
  applicationUrl?: string | null;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
  deadline?: string | null;
  applicationUrlQuality?: string | null;
  applicationUrlKind?: string | null;
  eligibility?: string | null;
  description?: string | null;
  objectives?: string | null;
  score?: number | null;
  scoringSource?: string | null;
  missingCriteria?: string[] | null;
  improvementPlan?: { gaps?: string[]; actions?: string[] } | null;
  firstTimeApplicantFriendly?: boolean | null;
  complexityHints?: string[] | null;
  /** The business's Business DNA completion, 0-100. A complete profile means most answers are ready. */
  profileCompletion?: number | null;
  /** Documents the application asks for, and the ones the business already has in its Data Vault. */
  documentsAsked?: ApplicationDocumentKind[] | null;
  documentsHeld?: ApplicationDocumentKind[] | null;
  /** What the funder's page says the application involves: questions, word and page limits, stages, interview. */
  applicationShape?: ApplicationShape | null;
}

export interface GrantEffortSignal {
  amount: number | null;
  /** Minutes used for ranking (effort band, scores, quickest first). Includes link confidence. */
  estimatedMinutes: number;
  /** What the reader sees: an honest range for the work itself, e.g. "Under 30 min". */
  estimatedTimeLabel: string;
  /** Minutes of work the range is based on: the application only, not how sure we are of the link. */
  workMinutes: number;
  /** One line on why, for this business: "You have the pitch deck it asks for", "Needs a business plan". */
  timeNote: string | null;
  effortBand: GrantEffortBand;
  roatLabel: GrantRoatLabel;
  priorityLabel: GrantPriorityLabel;
  opportunityScore: number;
  achievabilityScore: number;
  applicationPathway: GrantApplicationPathway;
  complexityBand: GrantEffortBand;
  recommendationCategory: GrantRecommendationCategory;
  whatToCheck: string[];
  effortReasons: string[];
}

const HOUR = 60;
const DAY_MS = 86_400_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToFive(value: number): number {
  return Math.round(value / 5) * 5;
}

function daysUntil(deadline?: string | null): number | null {
  if (!deadline) return null;
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return null;
  return Math.ceil((date.getTime() - Date.now()) / DAY_MS);
}

/**
 * An honest range, not a precise figure: the estimate comes from the grant's wording, not its
 * form, so "~1h 45m" claimed more than we know.
 */
export function timeRangeLabel(minutes: number): string {
  if (minutes <= 30) return "Under 30 min";
  if (minutes <= HOUR) return "Under an hour";
  if (minutes <= 2 * HOUR) return "1–2 hours";
  if (minutes <= 4 * HOUR) return "2–4 hours";
  if (minutes < 8 * HOUR) return "Half a day";
  return "A day or more";
}

/**
 * Scored competitions: many written answers marked by assessors, appendices and a project plan.
 * Their listings are often a single line, so they are recognised by who runs them and where they
 * are applied for, not by their wording.
 */
const COMPETITION_FUNDERS = /\b(innovate uk|ukri|uk research and innovation|epsrc|bbsrc|mrc|nerc|ahrc|esrc|stfc|medical research council|nihr|national institute for health (?:and care )?research|aria|advanced research and invention agency|horizon europe|european innovation council|eic\b|eureka|eurostars|dasa|defence and security accelerator|uk defence innovation|european space agency|\besa\b|uk space agency|national science foundation|\bnsf\b|national institutes of health|\bnih\b|\bsbir\b|\bsttr\b|darpa|department of energy|\bnasa\b)/i;
const COMPETITION_HOSTS = /(^|\.)(apply-for-innovation-funding\.service\.gov\.uk|ukri\.org|nihr\.ac\.uk|aria\.org\.uk|eic\.ec\.europa\.eu|ec\.europa\.eu|eurekanetwork\.org|grants\.gov|nsf\.gov|nih\.gov|sbir\.gov|darpa\.mil)$/i;
const COMPETITION_NAMES = /\b(smart grants?|collaborative r&d|feasibility stud(?:y|ies)|sbri|knowledge transfer partnership|ktp|eic accelerator|eic pathfinder|eic transition)\b/i;

function hostOf(url?: string | null): string {
  try {
    return url ? new URL(url).hostname : "";
  } catch {
    return "";
  }
}

export function isScoredCompetition(input: Pick<GrantEffortInput, "name" | "funder" | "applicationUrl" | "detailUrl" | "directApplicationUrl">): boolean {
  if (COMPETITION_FUNDERS.test(String(input.funder ?? "")) || COMPETITION_NAMES.test(String(input.name ?? ""))) return true;
  return [input.applicationUrl, input.detailUrl, input.directApplicationUrl].some((url) => COMPETITION_HOSTS.test(hostOf(url)));
}

/**
 * Lighter parts of a competition: an outline or expression-of-interest stage, or a small scheme
 * (travel awards, vouchers, small grants). A few hours, not days.
 */
const OUTLINE_STAGE = /\b(outline(?: stage| application| proposal)?|expressions? of interest|eoi|pre-?application|notice of intent|letter of intent|stage (?:one|1)\b|first stage)/i;
const SMALL_SCHEME = /\b(travel (?:award|grant|fund)|award scheme|small grants?|vouchers?|bursar(?:y|ies)|networking (?:award|grant|fund))\b/i;
const SMALL_AWARD = 25_000;
const LIGHT_COMPETITION_MIN_MINUTES = 150;

/** Floors for the shown time: an estimate that is too low costs more trust than one that is too high. */
const COMPETITION_MIN_MINUTES = 8 * HOUR;
const LARGE_AWARD = 100_000;
const LARGE_AWARD_MIN_MINUTES = 150;
/**
 * Time from the application's shape, when the funder's page states it: writing at about ten
 * minutes per hundred words (forty minutes a question when no limit is given), half an hour a
 * page, an hour for each later stage and preparation for an interview.
 */
const SHAPE_BASE_MINUTES = 30;
function minutesFromShape(shape: ApplicationShape): number | null {
  let minutes = SHAPE_BASE_MINUTES;
  let stated = false;
  if (shape.questions) {
    stated = true;
    minutes += shape.wordLimit && shape.wordLimit < 1000 ? shape.questions * (shape.wordLimit / 100) * 10 : shape.questions * 40;
  } else if (shape.wordLimit && shape.wordLimit >= 1000) {
    stated = true;
    minutes += (shape.wordLimit / 100) * 10;
  }
  if (shape.pages) {
    stated = true;
    minutes += shape.pages * 30;
  }
  if (shape.stages && shape.stages > 1) {
    stated = true;
    minutes += (shape.stages - 1) * 60;
  }
  if (shape.interview) {
    stated = true;
    minutes += shape.interview === "required" ? 90 : 45;
  }
  return stated ? minutes : null;
}
/** A scored competition is never shown as less than half a day, whatever its shape. */
const COMPETITION_SHAPE_MIN_MINUTES = 4 * HOUR + 5;

/** Business DNA completion at which most answers are ready, and below which it needs work first. */
const PROFILE_READY = 80;
const PROFILE_THIN = 50;
/** Loans ask for a business plan and cash flow forecast. */
const LOAN_NAME = /\bloans?\b/i;

/**
 * Starting point when the listing says little: "Under an hour". Only a listing that says its form
 * is short ("short application", "expression of interest") is shown as under 30 minutes.
 */
const BASE_WORK_MINUTES = 45;
const SHORT_FORM_WORDING = /\b(short (?:online )?(?:application|form)|simple (?:online )?(?:application|form)|quick (?:application|form)|one[- ]page (?:application|form)|expression of interest|eoi\b|short proposal form)/i;
/** The ranking's starting point, unchanged so match order does not move with the labels. */
const BASE_RANKING_MINUTES = 45;

function hasAny(text: string, terms: string[]): boolean {
  return terms.some((term) => text.includes(term));
}

export function estimateGrantEffort(input: GrantEffortInput): GrantEffortSignal {
  const amount = typeof input.amount === "number" && Number.isFinite(input.amount) ? input.amount : null;
  const score = typeof input.score === "number" && Number.isFinite(input.score) ? input.score : 0;
  const text = [
    input.eligibility,
    input.description,
    input.objectives,
    ...(input.complexityHints ?? []),
    ...(input.missingCriteria ?? []),
    ...(input.improvementPlan?.gaps ?? []),
    ...(input.improvementPlan?.actions ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const reasons: string[] = [];
  // Work the application itself needs, from what the grant's wording asks for.
  let minutes = 0;
  const verifiedDirect =
    input.applicationUrlQuality === "verified_direct" ||
    input.applicationUrlQuality === "verified_portal" ||
    input.applicationUrlKind === "direct_form" ||
    input.applicationUrlKind === "portal";

  // How sure we are of the application link. It affects ranking, not how long the form takes.
  const linkAdjustment = verifiedDirect ? -15 : 30;
  reasons.push(verifiedDirect ? "Verified application route" : "Grant page route needs manual review");

  if (hasAny(text, ["research and development", "r&d", "feasibility", "prototype", "technical work package"])) {
    minutes += 35;
    reasons.push("Technical project evidence likely required");
  }
  if (hasAny(text, ["collaboration", "consortium", "partner", "academic", "university", "letter of support"])) {
    minutes += 35;
    reasons.push("Partnership evidence may be needed");
  }
  if (hasAny(text, ["procurement", "contract", "tender", "framework", "defence", "defense", "phase 2", "stage two", "clinical trial"])) {
    minutes += 45;
    reasons.push("Strategic or tender-style application pathway");
  }
  if (hasAny(text, ["match funding", "co-funding", "budget", "cash flow", "financial statements", "accounts"])) {
    minutes += 25;
    reasons.push("Budget or finance evidence likely required");
  }
  if (hasAny(text, ["impact", "beneficiaries", "outcomes", "monitoring", "evaluation", "kpi"])) {
    minutes += 15;
    reasons.push("Impact case needs clear proof");
  }
  if (amount != null && amount >= 250_000) {
    minutes += 25;
    reasons.push("Higher-value opportunity likely needs fuller evidence");
  } else if (amount != null && amount <= 25_000) {
    minutes -= 5;
    reasons.push("Smaller funding amount usually means lighter application effort");
  }

  const missingCount =
    (input.missingCriteria?.length ?? 0) +
    (input.improvementPlan?.gaps?.length ?? 0) +
    (input.improvementPlan?.actions?.length ?? 0);
  if (missingCount > 0) {
    minutes += Math.min(35, missingCount * 8);
    reasons.push("Business DNA evidence gaps need filling");
  }
  if (input.firstTimeApplicantFriendly === true) {
    minutes -= 10;
    reasons.push("Suitable for first-time applicants");
  } else if (input.firstTimeApplicantFriendly === false) {
    minutes += 15;
    reasons.push("May be better for experienced applicants");
  }

  const deadlineDays = daysUntil(input.deadline);
  if (deadlineDays != null && deadlineDays >= 0 && deadlineDays <= 7) {
    reasons.push("Deadline is urgent");
  }

  // For this business: documents to make take time; a complete Business DNA saves it.
  const asked = [...new Set(input.documentsAsked ?? [])];
  const heldSet = new Set(input.documentsHeld ?? []);
  const toMake = asked.filter((kind) => !heldSet.has(kind));
  const alreadyHeld = asked.filter((kind) => heldSet.has(kind));
  const completion = typeof input.profileCompletion === "number" ? input.profileCompletion : null;
  let personal = Math.min(60, toMake.length * 20);
  if (toMake.length) reasons.push(`Needs your ${listKinds(toMake)}, not yet in your Data Vault`);
  if (completion != null && completion >= PROFILE_READY) {
    personal -= 15;
    reasons.push("Your Business DNA already covers most answers");
  } else if (completion != null && completion < PROFILE_THIN) {
    personal += 15;
    reasons.push("Your Business DNA needs filling in first");
  }
  const documentNote = toMake.length
    ? `needs your ${listKinds(toMake)}`
    : alreadyHeld.length
      ? `you have the ${listKinds(alreadyHeld)}`
      : null;
  const shapeNote = describeApplication(input.applicationShape);
  const timeNote = shapeNote
    ? [shapeNote, documentNote].filter(Boolean).join(" · ")
    : toMake.length
    ? `Needs your ${listKinds(toMake)}`
    : alreadyHeld.length
      ? `You have the ${listKinds(alreadyHeld)} it asks for`
      : completion != null && completion < PROFILE_THIN
        ? "Fill in your Business DNA first"
        : null;

  const shortForm = SHORT_FORM_WORDING.test(text);
  if (shortForm) reasons.push("The listing describes a short application form");
  const shapeMinutes = input.applicationShape ? minutesFromShape(input.applicationShape) : null;
  const involves = describeApplication(input.applicationShape);
  if (shapeMinutes != null && involves) reasons.unshift(`From the funder's page: ${involves}`);
  let workMinutes = shapeMinutes != null
    // The funder's own description of the application replaces the guess from the listing's wording.
    ? clamp(roundToFive(shapeMinutes + personal), 15, 960)
    : clamp(roundToFive(BASE_WORK_MINUTES + minutes + personal - (shortForm ? 20 : 0)), 15, 360);
  // Never "Under 30 min" without the listing saying the form is short, however ready the business.
  if (!shortForm && shapeMinutes == null) workMinutes = Math.max(workMinutes, 35);
  if (shapeMinutes != null) {
    if (isScoredCompetition(input) && !OUTLINE_STAGE.test(String(input.name ?? ""))) workMinutes = Math.max(workMinutes, COMPETITION_SHAPE_MIN_MINUTES);
  } else if (isScoredCompetition(input)) {
    const label = `${input.name ?? ""} ${text}`;
    if (OUTLINE_STAGE.test(String(input.name ?? ""))) {
      workMinutes = Math.max(workMinutes, LIGHT_COMPETITION_MIN_MINUTES);
      reasons.unshift("Outline or first stage of a scored competition");
    } else if (SMALL_SCHEME.test(label) || (amount != null && amount <= SMALL_AWARD)) {
      // A small scheme that says its form is short can be quicker still.
      if (!shortForm) workMinutes = Math.max(workMinutes, LIGHT_COMPETITION_MIN_MINUTES);
      reasons.unshift("Small award from a competition funder");
    } else {
      workMinutes = Math.max(workMinutes, COMPETITION_MIN_MINUTES);
      reasons.unshift("Scored competition: written answers, appendices and a project plan");
    }
  } else if ((amount != null && amount >= LARGE_AWARD) || LOAN_NAME.test(String(input.name ?? ""))) {
    workMinutes = Math.max(workMinutes, LARGE_AWARD_MIN_MINUTES);
  }
  // Ranking keeps its previous formula exactly (base 45 plus the link adjustment).
  minutes = clamp(roundToFive(BASE_RANKING_MINUTES + linkAdjustment + minutes), 15, 360);
  const effortBand: GrantEffortBand =
    minutes <= 35 ? "Quick win" : minutes <= 105 ? "Standard" : minutes <= 210 ? "Heavy" : "Strategic";
  const applicationPathway: GrantApplicationPathway =
    effortBand === "Quick win"
      ? "Quick form"
      : effortBand === "Standard"
        ? "Standard"
        : effortBand === "Heavy"
          ? "Heavy"
          : "Strategic";

  const valuePerHour = amount != null ? amount / Math.max(minutes / HOUR, 0.25) : null;
  const roatLabel: GrantRoatLabel =
    valuePerHour != null
      ? valuePerHour >= 5000
        ? "Excellent"
        : valuePerHour >= 1500
          ? "Good"
          : valuePerHour >= 500
            ? "Medium"
            : "Low"
      : score >= 85 && minutes <= 90
        ? "Good"
        : score >= 50 && minutes <= 120
          ? "Medium"
          : "Low";

  const urgencyBoost =
    deadlineDays != null && deadlineDays >= 0
      ? deadlineDays <= 7
        ? 14
        : deadlineDays <= 21
          ? 8
          : 0
      : 0;
  const linkBoost = verifiedDirect ? 8 : 0;
  const roatBoost = roatLabel === "Excellent" ? 14 : roatLabel === "Good" ? 9 : roatLabel === "Medium" ? 4 : 0;
  const effortPenalty = effortBand === "Strategic" ? 15 : effortBand === "Heavy" ? 10 : effortBand === "Standard" ? 4 : 0;
  const opportunityScore = clamp(Math.round(score * 0.65 + roatBoost + urgencyBoost + linkBoost - effortPenalty), 1, 100);
  const achievabilityScore = clamp(
    Math.round(score * 0.7 + linkBoost + (input.firstTimeApplicantFriendly === true ? 6 : 0) - effortPenalty - Math.min(18, missingCount * 3)),
    1,
    100
  );

  const priorityLabel: GrantPriorityLabel =
    (missingCount >= 3 && score < 85) || (effortBand === "Strategic" && score < 80)
      ? "Build readiness first"
      : score >= 85 && (deadlineDays == null || deadlineDays <= 21 || roatLabel === "Excellent")
      ? "Apply today"
      : score >= 50 && (deadlineDays == null || deadlineDays <= 45 || roatLabel !== "Low")
        ? "Review this week"
        : "Lower priority";
  const recommendationCategory: GrantRecommendationCategory =
    priorityLabel === "Build readiness first"
      ? "Build readiness first"
      : score >= 85 && achievabilityScore >= 78 && effortBand !== "Strategic"
        ? "Best first"
        : score >= 75 && effortBand === "Quick win"
          ? "Good first application"
          : effortBand === "Strategic"
            ? "Strategic opportunity"
            : "Growth opportunity";
  const whatToCheck = [
    verifiedDirect ? null : "Confirm the direct application route on the funder page.",
    deadlineDays != null && deadlineDays >= 0 && deadlineDays <= 14 ? "Check the deadline before starting." : null,
    hasAny(text, ["match funding", "co-funding", "own contribution"]) ? "Confirm match funding or own contribution requirements." : null,
    hasAny(text, ["reimbursement", "paid in arrears", "claim back", "cash flow"]) ? "Check whether costs are reimbursed after spend." : null,
    hasAny(text, ["collaboration", "consortium", "academic", "university", "partner"]) ? "Confirm partner or collaboration requirements." : null,
    hasAny(text, ["property", "premises", "leaseholder", "tenant"]) ? "Confirm property or premises eligibility." : null,
  ].filter((item): item is string => Boolean(item));

  return {
    amount,
    estimatedMinutes: minutes,
    estimatedTimeLabel: timeRangeLabel(workMinutes),
    workMinutes,
    timeNote,
    effortBand,
    roatLabel,
    priorityLabel,
    opportunityScore,
    achievabilityScore,
    applicationPathway,
    complexityBand: effortBand,
    recommendationCategory,
    whatToCheck: whatToCheck.slice(0, 4),
    effortReasons: reasons.slice(0, 4),
  };
}
