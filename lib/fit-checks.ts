import { fundingGap } from "@/lib/eligibility-score-guards";
import { accountsStrain, readCheckSummary } from "@/lib/business-check/flags";
import { resolveGrantFundingValue } from "@/lib/grant-value";

/**
 * The three checks a business owner needs answered before spending time on an application:
 * does my company qualify, does the money meet my need, and can I accept the terms.
 *
 * These are screening results from the listing and the Business DNA. They are not confirmed
 * eligibility: "met" means nothing in what we hold contradicts it, "check" means the listing
 * or the profile does not say, and "fail" means a published rule or a stated need rules it out.
 */
export type FitStatus = "met" | "check" | "fail";

export type FitCheck = {
  status: FitStatus;
  /** One short phrase shown beside the badge, e.g. "£49k funding gap". */
  reason: string;
};

export type FitChecks = {
  company: FitCheck;
  funding: FitCheck;
  terms: FitCheck;
  /** Number of checks with status "met" (0 to 3). */
  metCount: number;
  /** True when the grant is tied to the business's own town, county or borough. */
  local: boolean;
  /** The place that made it local, for display. */
  localArea: string | null;
  /** Smaller yes / check / no facts shown under the three checks. */
  keyItems: FitKeyItem[];
  /** The first of the business's funding purposes that the grant's own text mentions. */
  matchedPurpose: string | null;
  /** True for loans and other repayable finance, so the card can say so. */
  repayable: boolean;
};

export type FitKeyItem = { label: string; status: FitStatus };

export type FitCheckProfile = {
  location?: string | null;
  region?: string | null;
  localAuthority?: string | null;
  fundingMin?: number | null;
  fundingMax?: number | null;
  fundingPurposes?: string[] | null;
  coFundingCapacity?: string | null;
  coFundingAvailable?: string | null;
  reimbursementReadiness?: string | null;
  /** Key traits of the business's latest business check (its filed accounts). */
  businessCheckSummary?: unknown;
};

export type FitCheckGrant = {
  name?: string | null;
  amount?: number | null;
  applicantMaxAmount?: number | null;
  fundingValueType?: string | null;
  regions?: string[] | null;
  deadline?: string | Date | null;
  /** True when the scheme has no closing date because it is open all year. */
  openAllYear?: boolean;
  eligibility?: string | null;
  description?: string | null;
  objectives?: string | null;
  opportunityType?: string | null;
};

export type FitCheckInput = {
  profile: FitCheckProfile;
  grant: FitCheckGrant;
  /** Gaps recorded by the scoring guards and the AI assessment. */
  missing: string[];
  score: number;
  /** "openai" when the full AI assessment has run; anything else is a lighter screen. */
  scoringSource?: string | null;
};

const COMPANY_FAIL = /applicant type mismatch|applicant type appears restricted|region mismatch|region\/location does not match|restricted to|not open to businesses|must be uk based/i;
const COMPANY_CHECK = /company (registration )?age|year established|registration date|trading|revenue|turnover|employee|team size|staff|legal structure|sector|business stage|measurable eligibility|eligibility gaps|core grant focus|core relevance/i;
const PURPOSE_CHECK = /funding purpose/i;

const COUNTRY_LEVEL = /^(uk|u\.k\.|united kingdom|great britain|britain|england|scotland|wales|northern ireland|global|international|worldwide|europe|eu|european union|national|nationwide|all)$/i;

function compactMoney(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `£${(value / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1)}m`;
  if (abs >= 1_000) return `£${Math.round(value / 1_000)}k`;
  return `£${Math.round(value)}`;
}

/** Sub-national places named in the profile: town, county, borough. Lower-cased. */
function profilePlaces(profile: FitCheckProfile): string[] {
  return [profile.location, profile.region, profile.localAuthority]
    .flatMap((value) => String(value ?? "").split(/[,/]| and /i))
    .map((part) => part.trim().toLowerCase().replace(/\s+(city|county|borough|district)\s+council$/i, ""))
    .filter((part) => part.length > 2 && !COUNTRY_LEVEL.test(part));
}

export function localMatch(profile: FitCheckProfile, grant: FitCheckGrant): string | null {
  const places = profilePlaces(profile);
  if (places.length === 0) return null;
  for (const region of grant.regions ?? []) {
    const name = String(region ?? "").trim();
    const lower = name.toLowerCase();
    if (!lower || COUNTRY_LEVEL.test(lower)) continue;
    if (places.some((place) => lower.includes(place) || place.includes(lower))) return name;
  }
  return null;
}

function companyCheck(input: FitCheckInput): FitCheck {
  const failed = input.missing.find((item) => COMPANY_FAIL.test(item));
  if (failed) {
    return {
      status: "fail",
      reason: /region|location/i.test(failed) ? "Outside the grant's area" : "Not open to your type of organisation",
    };
  }
  const unclear = input.missing.filter((item) => COMPANY_CHECK.test(item));
  if (unclear.length > 0) {
    return { status: "check", reason: unclear.length === 1 ? "1 company rule to check" : `${unclear.length} company rules to check` };
  }
  if (input.scoringSource !== "openai") {
    return { status: "check", reason: "Company rules not fully assessed yet" };
  }
  return { status: "met", reason: "No rule found that excludes you" };
}

function fundingCheck(input: FitCheckInput): FitCheck {
  const gap = fundingGap(input.profile, input.grant);
  if (gap) return { status: "fail", reason: `${compactMoney(gap.gap)} funding gap` };

  const value = resolveGrantFundingValue({
    amount: input.grant.amount,
    applicantMaxAmount: input.grant.applicantMaxAmount,
    fundingValueType: input.grant.fundingValueType,
  });
  const awardKnown =
    value.amount != null && value.type !== "programme_total" && value.type !== "applicant_typical";
  const target = Number(input.profile.fundingMin);
  if (!awardKnown) return { status: "check", reason: "Ask the funder for the award size" };
  if (!Number.isFinite(target) || target <= 0) return { status: "check", reason: "Add your funding target" };
  if (input.missing.some((item) => PURPOSE_CHECK.test(item))) {
    return { status: "check", reason: "Check what the money can be spent on" };
  }
  return { status: "met", reason: "Award covers your target" };
}

/** Listing wording that says the applicant must put in some of the money themselves. */
export const MATCH_FUNDING_WORDING = /match(ed)? funding|co-?funding|own contribution|\b\d{1,2}% (of|towards) (the )?(project|eligible) costs?\b/;

function termsCheck(input: FitCheckInput): FitCheck {
  const text = [input.grant.eligibility, input.grant.description, input.grant.objectives]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const needsMatch = MATCH_FUNDING_WORDING.test(text);
  const paidInArrears = /paid in arrears|reimburs|claim back|retrospective(ly)? claim/.test(text);
  const repayable = isRepayable(input.grant) || /\bequity\b/.test(text);

  const noCoFunding = /none|not available|cannot|no capacity|^no\b/i.test(
    `${input.profile.coFundingCapacity ?? ""} ${input.profile.coFundingAvailable ?? ""}`.trim(),
  );
  if (needsMatch && noCoFunding) return { status: "fail", reason: "Needs match funding you don't have" };
  // The business's filed accounts (from its business check) show strain: flag, don't fail.
  const strain = accountsStrain(readCheckSummary(input.profile as Record<string, unknown>));
  if (needsMatch && strain) return { status: "check", reason: `Match funding needed; your accounts show ${strain}` };
  if (needsMatch) return { status: "check", reason: "Match funding required" };
  if (repayable) return { status: "check", reason: "Repayable: check rate and security" };
  if (paidInArrears) return { status: "check", reason: "Paid in arrears" };
  if (!text.trim()) return { status: "check", reason: "Terms not published in the listing" };
  return { status: "met", reason: "No match funding or repayment in the listing" };
}

function grantText(grant: FitCheckGrant): string {
  return [grant.eligibility, grant.description, grant.objectives].filter(Boolean).join(" ").toLowerCase();
}

export function isRepayable(grant: FitCheckGrant): boolean {
  return (
    /loan|debt|equity/i.test(String(grant.opportunityType ?? "")) ||
    /\bloans?\b|\bfinance facility\b|\binvestment fund\b/i.test(String(grant.name ?? "")) ||
    /\bloans?\b|\brepay|interest rate|personal guarantee/.test(grantText(grant))
  );
}

/** The first profile funding purpose whose own words appear in the grant's text. */
export function matchedPurpose(profile: FitCheckProfile, grant: FitCheckGrant): string | null {
  const text = grantText(grant)
    .replace(/\br\s*&\s*d\b/g, "research development")
    .replace(/\bai\b/g, "artificial intelligence");
  if (!text) return null;
  for (const purpose of profile.fundingPurposes ?? []) {
    const terms = String(purpose)
      .toLowerCase()
      .replace(/\br\s*&\s*d\b/g, "research development")
      .replace(/\bai\b/g, "artificial intelligence")
      .split(/[\s/&,-]+/)
      .filter((term) => term.length > 3 && !/^(team|with|your|from|into|other)$/.test(term));
    if (terms.length > 0 && terms.some((term) => text.includes(term))) return String(purpose);
  }
  return null;
}

function keyItems(input: FitCheckInput, checks: { company: FitCheck; funding: FitCheck; terms: FitCheck }, localArea: string | null): FitKeyItem[] {
  const missing = input.missing.join(" | ").toLowerCase();
  const text = grantText(input.grant);
  const assessed = input.scoringSource === "openai";
  const areaFail = /region mismatch|region\/location does not match/.test(missing);
  const typeFail = /applicant type mismatch|applicant type appears restricted|restricted to|not open to businesses/.test(missing);
  const deadlineTime = input.grant.deadline ? new Date(input.grant.deadline).getTime() : NaN;

  const items: FitKeyItem[] = [
    { label: localArea ? `${localArea} area` : "Area served", status: areaFail ? "fail" : localArea || assessed ? "met" : "check" },
    { label: "Organisation type", status: typeFail ? "fail" : assessed ? "met" : "check" },
    {
      label: "Trading history",
      status: /company (registration )?age|year established|registration date|trading/.test(missing) ? "check" : assessed ? "met" : "check",
    },
    {
      label: "Size and revenue",
      status: /revenue|turnover|employee|team size|staff/.test(missing) ? "check" : assessed ? "met" : "check",
    },
    {
      label: "Permitted spending",
      status: /funding purpose/.test(missing) ? "check" : matchedPurpose(input.profile, input.grant) ? "met" : "check",
    },
    { label: checks.funding.status === "fail" ? checks.funding.reason : "Award covers target", status: checks.funding.status },
    {
      label: "No match funding",
      status: /match(ed)? funding|co-?funding|own contribution/.test(text) ? (checks.terms.status === "fail" ? "fail" : "check") : text ? "met" : "check",
    },
    { label: "Not repayable", status: isRepayable(input.grant) ? "check" : text ? "met" : "check" },
    input.grant.openAllYear && !Number.isFinite(deadlineTime)
      ? { label: "Open all year", status: "met" }
      : { label: "Deadline open", status: Number.isFinite(deadlineTime) ? (deadlineTime >= Date.now() ? "met" : "fail") : "check" },
  ];
  return items;
}

export function deriveFitChecks(input: FitCheckInput): FitChecks {
  const company = companyCheck(input);
  const funding = fundingCheck(input);
  const terms = termsCheck(input);
  const localArea = localMatch(input.profile, input.grant);
  return {
    company,
    funding,
    terms,
    metCount: [company, funding, terms].filter((check) => check.status === "met").length,
    local: localArea != null,
    localArea,
    keyItems: keyItems(input, { company, funding, terms }, localArea),
    matchedPurpose: matchedPurpose(input.profile, input.grant),
    repayable: isRepayable(input.grant),
  };
}

const GENERIC_PROGRAMME_WORDS = new Set([
  "competition", "competitions", "grant", "grants", "fund", "funds", "funding", "opportunity", "opportunities",
  "programme", "programmes", "program", "programs", "scheme", "schemes", "support", "calls", "call", "open", "current",
]);

/**
 * True when a record is named after the funder plus a generic word ("Innovate UK Competitions").
 * That is a funder's catalogue page, not one grant, so it should not lead the page.
 */
export function isGenericProgrammeName(name?: string | null, funder?: string | null): boolean {
  const tokens = (value?: string | null) =>
    String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
  const funderTokens = new Set(tokens(funder));
  const nameTokens = tokens(name);
  if (nameTokens.length === 0) return true;
  const distinctive = nameTokens.filter((token) => !funderTokens.has(token) && !GENERIC_PROGRAMME_WORDS.has(token));
  return distinctive.length === 0;
}

export type TopPickKind = "quickest" | "local" | "fit" | "also";

export type TopPickCandidate = {
  grantId: string;
  score: number;
  minutes: number | null;
  fitChecks: Pick<FitChecks, "company" | "local" | "metCount">;
};

/**
 * Choose up to three different grants to lead the page: the best fit, the quickest to apply
 * for, and the best one tied to the business's own area. Grants that fail the company check
 * are never picked. When there is no local grant, the third slot goes to the next best fit.
 */
export function pickTopMatches<T extends TopPickCandidate>(
  candidates: T[],
): Array<{ kind: TopPickKind; grant: T }> {
  const pool = candidates.filter((item) => item.fitChecks.company.status !== "fail");
  const byFit = [...pool].sort(
    (a, b) => b.score - a.score || b.fitChecks.metCount - a.fitChecks.metCount,
  );
  const picks: Array<{ kind: TopPickKind; grant: T }> = [];
  const taken = new Set<string>();
  const take = (kind: TopPickKind, grant: T | undefined) => {
    if (!grant || taken.has(grant.grantId)) return;
    taken.add(grant.grantId);
    picks.push({ kind, grant });
  };

  const bestFit = byFit[0];
  // Always offer a quickest option: the least application work among the other matches,
  // with the better fit winning a tie.
  const quickest = [...pool]
    .filter((item) => item.minutes != null && item.grantId !== bestFit?.grantId)
    .sort((a, b) => (a.minutes ?? 0) - (b.minutes ?? 0) || b.score - a.score)[0];
  const local = byFit.find(
    (item) => item.fitChecks.local && item.grantId !== bestFit?.grantId && item.grantId !== quickest?.grantId,
  );

  take("quickest", quickest);
  take("local", local);
  take("fit", bestFit);
  for (const next of byFit) {
    if (picks.length >= 3) break;
    take("also", next);
  }

  const order: Record<TopPickKind, number> = { quickest: 0, local: 1, fit: 2, also: 3 };
  return picks.sort((a, b) => order[a.kind] - order[b.kind]);
}
