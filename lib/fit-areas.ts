import { MATCH_FUNDING_WORDING, type FitChecks, type FitStatus } from "@/lib/fit-checks";
import { accountsLabel, accountsStrain, readCheckSummary } from "@/lib/business-check/flags";
import type { FitReading } from "@/lib/fit-terms-reader";
import { minimumTradingMonths, monthsBetween, normaliseCompanyNumber, type CompanyRecord } from "@/lib/company-record";

/**
 * The twelve fit areas a funding option is screened against, in three groups: does the company
 * qualify, does the money work, and can the application be completed and its terms accepted.
 *
 * The structure follows the funding fit matrix supplied by ID8: each area rolls up from its
 * individual checks, and the areas roll up into one decision. Statuses are screening results
 * from the listing and the Business DNA, not confirmed eligibility:
 *   pass    = what we hold supports it
 *   unknown = not resolved yet, so it needs checking
 *   fail    = a published rule or a stated need rules it out
 *   na      = does not apply to this kind of funding
 */
export type AreaStatus = "pass" | "unknown" | "fail" | "na";
export type FitAreaGroup = "company" | "money" | "application";
export type FitAreaId = "G01" | "G02" | "G03" | "G04" | "G05" | "G06" | "G07" | "G08" | "G09" | "G10" | "G11" | "G12";

export const FIT_AREA_GROUPS: Record<FitAreaGroup, string> = {
  company: "Your company",
  money: "The money",
  application: "The application",
};

export const FIT_AREAS: Array<{ id: FitAreaId; name: string; group: FitAreaGroup; unresolved: string }> = [
  { id: "G01", name: "Identity and location", group: "company", unresolved: "Check the funder accepts your legal form and where you are based." },
  { id: "G02", name: "Trading, sector and size", group: "company", unresolved: "Check any limits on trading time, sector, staff or turnover." },
  { id: "G03", name: "Checks and exclusions", group: "company", unresolved: "Check the funder's list of who cannot apply." },
  { id: "G04", name: "Permitted spending", group: "money", unresolved: "Check that what you want to spend on is allowed." },
  { id: "G05", name: "Funding amount", group: "money", unresolved: "Check how much one applicant can receive." },
  { id: "G06", name: "Guarantees and security", group: "money", unresolved: "Check whether a personal guarantee or security is asked for." },
  { id: "G07", name: "Match and upfront cash", group: "money", unresolved: "Check whether you must put in your own money or pay first and claim back." },
  { id: "G08", name: "Deadline and timing", group: "money", unresolved: "Check the closing date and when the money would arrive." },
  { id: "G09", name: "Revenue and affordability", group: "money", unresolved: "Check any revenue test and whether repayments are affordable." },
  { id: "G10", name: "Complete application", group: "application", unresolved: "See what the form asks for and what documents you need." },
  { id: "G11", name: "Terms and obligations", group: "application", unresolved: "Read the reporting, clawback and other conditions before accepting an award." },
  { id: "G12", name: "Written confirmation", group: "application", unresolved: "Nothing is confirmed until the funder says so in writing." },
];

/** The evidence a funder is likely to ask for in each area: what to have ready before applying. */
export const AREA_PROOF: Record<FitAreaId, string> = {
  G01: "Companies House record, or your constitution if not a company, and proof of address",
  G02: "Latest accounts showing turnover, staff numbers and trading start",
  G03: "Up-to-date filings, and a note of any other public funding received",
  G04: "A costed budget showing what the money pays for",
  G05: "Your total project cost and the amount you are asking for",
  G06: "The lender's terms on guarantees and security",
  G07: "Evidence of match funding, or cash to cover costs until you claim",
  G08: "A project plan with start and end dates",
  G09: "A cash-flow forecast showing repayments are affordable",
  G10: "The application form and the documents it lists",
  G11: "The funder's terms and conditions, read and accepted",
  G12: "A written offer or grant agreement from the funder",
};

/** Keys under which the business's own proof ticks and the funder's confirmation are stored. */
export const proofKey = (area: FitAreaId) => `proof${area.toLowerCase()}`;
export const WRITTEN_CONFIRMATION_KEY = "confirmwritten";

export type FitAreaItem = {
  label: string;
  status: AreaStatus;
  /** The funder's own wording, when the check came from a published rule. */
  rule?: string;
  /** Stable id for a check the user can settle. */
  key?: string;
  /**
   * How an unresolved check is settled: "answer" = the user says whether it holds for them,
   * "profile" = a detail is missing from the Business DNA, "none" = nothing to do in the app.
   */
  how: FitItemResolve;
  /** True when the status comes from the user's own answer. */
  answered?: boolean;
  /** True for a funder's "not open to" rule, where the safe answer is "this is not us". */
  exclusion?: boolean;
  /** For a summary check the business answers itself: the question to put to them. */
  question?: string;
  /** For a profile gap: the Business DNA step and field that answer it. */
  profileStep?: number;
  profileField?: string;
  /** What to do, when the check itself says it better than the area's general prompt. */
  advice?: string;
  /** Information from the funder's page (a date, an amount, a document list): shown, never judged. */
  info?: boolean;
  /** The business's answer to the same check on another grant: offered, never counted until accepted. */
  suggestion?: FitAnswerSuggestion;
  /** The grant whose identical rule the business already answered; that answer settles this one. */
  answeredOn?: string;
  /** Settled from the Business DNA (e.g. where the business is based), with no question needed. */
  fromProfile?: string;
};

/** An answer the business gave to the same (or an almost identically worded) check on another grant. */
export type FitAnswerSuggestion = { ok: boolean; grantId: string; grantName: string };

/** One saved answer on another grant, as stored: its check key, the wording the user saw, and the answer. */
export type EarlierFitAnswer = { key: string; text: string | null; ok: boolean; grantId: string; grantName: string };

export type FitItemResolve = "answer" | "profile" | "none";

export type FitNextAction = {
  text: string;
  /** The area it belongs to, so the question can be worded for it. */
  area?: FitAreaId;
  how: FitItemResolve;
  key?: string;
  exclusion?: boolean;
  profileStep?: number;
  profileField?: string;
};

/**
 * The summary checks a business can settle. When the Business DNA lacks the detail, the check
 * points at the exact step and field. When the detail is there but the listing does not say
 * enough to judge it, the business is asked instead: sending them back to a complete profile
 * would go nowhere.
 */
const KEY_ITEM_SOURCES: Record<string, { step: number; field: string; fields: string[]; question: string }> = {
  "Area served": { step: 1, field: "localAuthority", fields: ["location", "localAuthority"], question: "Your business is based in, or works in, the area this grant serves" },
  "Organisation type": { step: 1, field: "legalStructure", fields: ["legalStructure", "businessType"], question: "Your type of organisation is one this grant accepts" },
  "Trading history": { step: 1, field: "tradingStartDate", fields: ["incorporationDate", "tradingStartDate", "yearEstablished"], question: "Your business has traded long enough for this grant" },
  "Size and revenue": { step: 3, field: "employeeCount", fields: ["employeeCount", "annualRevenue"], question: "Your staff numbers and turnover are within this grant's limits" },
  "Permitted spending": { step: 4, field: "fundingPurposes", fields: ["fundingPurposes", "fundingDetails"], question: "What you want funding for is something this grant pays for" },
  "No match funding": { step: 4, field: "coFundingCapacity", fields: ["coFundingCapacity", "coFundingAvailable"], question: "You can cover any match funding or upfront costs this grant asks for" },
  // With a funding target in the Business DNA, what's left unknown is the grant's award size.
  "Award covers target": { step: 4, field: "fundingMin", fields: ["fundingMin", "fundingMax"], question: "The award on offer covers the amount you need" },
};

function hasValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((entry) => String(entry ?? "").trim());
  if (typeof value === "number") return Number.isFinite(value);
  return String(value ?? "").trim().length > 0;
}

/** The profile page, opened on the step and field that answer a check. */
export function profileHref(step?: number, field?: string, grantId?: string): string {
  const params = new URLSearchParams();
  if (step) params.set("step", String(step));
  if (field) params.set("field", field);
  if (grantId) params.set("grantId", grantId);
  const query = params.toString();
  return query ? `/profile?${query}` : "/profile";
}

export type FitArea = {
  id: FitAreaId;
  name: string;
  group: FitAreaGroup;
  status: AreaStatus;
  items: FitAreaItem[];
  /** What to do about this area, when it is not a pass. */
  action: FitNextAction | null;
  /** The evidence to have ready for this area, and whether the business says it has it. */
  proof: string;
  proofHeld: boolean;
};

/**
 * stop      = at least one area fails, so further work is wasted
 * check     = nothing fails, but company or money areas are unresolved
 * ready     = company and money areas are all supported; only the application itself remains
 * confirmed = every area passes and the funder has confirmed in writing
 */
export type FitDecision = "stop" | "check" | "ready" | "confirmed";

export type FitAreasResult = {
  areas: FitArea[];
  decision: FitDecision;
  decisionReason: string;
  counts: Record<AreaStatus, number>;
  /** Up to three things to do next, most important first. */
  nextActions: FitNextAction[];
  /** Unresolved checks the user can settle by answering, and by completing their profile. */
  toAnswer: number;
  profileGaps: number;
};

export type FitAreasInput = {
  checks: FitChecks | null;
  /** Rules read from the funder's listing: eligibility criteria and hard gates. */
  rules: string[];
  /** Who the funder says cannot apply. */
  exclusions: string[];
  /** Criteria the scoring found the business meets, and the ones it could not confirm. */
  met: string[];
  missing: string[];
  /** True for loans and other repayable finance. */
  repayable: boolean;
  /** The user's own answers, by check key: true = this is fine for us, false = it rules us out. */
  answers?: Record<string, boolean>;
  /** The same business's answers on other grants, newest first, offered as suggestions. */
  earlierAnswers?: EarlierFitAnswer[];
  /** The Business DNA, to tell a missing detail from one the listing cannot judge. */
  profile?: Record<string, unknown> | null;
  /** The grant's closing date and text, for the business's own terms (timing, guarantees, cash). */
  grant?: { deadline?: string | Date | null; text?: string | null; openAllYear?: boolean } | null;
  /** Rules and terms read from the funder's own page, with the sentence each came from. */
  reading?: FitReading | null;
  /**
   * The business's public record at Companies House: the record when found, null when the
   * number is missing or was not found, and undefined when no lookup was made.
   */
  companyRecord?: CompanyRecord | null;
};

const CLOSED_STATUS = /dissolved|liquidation|administration|receivership|insolvency|closed|converted|removed/i;

function plainCompanyName(name: unknown): string {
  return String(name ?? "").toLowerCase().replace(/\b(limited|ltd|plc|llp|cic|the)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Facts from Companies House: the company is active, its registered name, when it was
 * incorporated, and whether its filings are up to date.
 */
function companyItems(input: FitAreasInput): Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> {
  const profile = input.profile;
  // Undefined means the caller did not look the company up; null means it looked and found nothing.
  if (!profile || input.companyRecord === undefined) return [];
  const structure = String(profile.legalStructure ?? profile.businessType ?? "").toLowerCase();
  // Only companies are registered at Companies House.
  if (structure && !/limited|ltd|plc|llp|cic|company|incorporat/.test(structure)) return [];
  const out: Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> = [];
  const number = normaliseCompanyNumber(String(profile.registrationNumber ?? ""));
  const record = input.companyRecord;
  if (!number) {
    out.push({ area: "G01", item: { label: "Company registration number", status: "unknown", how: "profile", profileStep: 1, profileField: "registrationNumber" } });
    return out;
  }
  if (!record) {
    out.push({ area: "G01", item: { label: `We could not find company ${number} at Companies House: check the number in your Business DNA`, status: "unknown", how: "profile", profileStep: 1, profileField: "registrationNumber" } });
    return out;
  }
  const struckOff = record.warnings.includes("Proposal to strike off");
  out.push({
    area: "G01",
    item: CLOSED_STATUS.test(record.status) || struckOff
      ? { label: `Companies House lists ${record.name} as ${struckOff ? "facing a proposal to strike off" : record.status}`, status: "fail", how: "none" }
      : { label: `Active at Companies House: ${record.name} (${record.number})`, status: record.status === "active" ? "pass" : "unknown", how: "none", advice: record.status === "active" ? undefined : `Companies House lists the company as ${record.status}: check this with the funder.` },
  });
  const profileName = plainCompanyName(profile.businessName);
  if (profileName && plainCompanyName(record.name) !== profileName) {
    out.push({ area: "G01", item: { label: `Your registered name is ${record.name}: use it on applications (your profile says ${String(profile.businessName)})`, status: "unknown", how: "profile", profileStep: 1, profileField: "businessName" } });
  }
  if (record.incorporatedOn) {
    const months = monthsBetween(record.incorporatedOn);
    const age = months >= 24 ? `${Math.floor(months / 12)} years ago` : `${months} months ago`;
    out.push({ area: "G02", item: { label: `Incorporated ${shortDate(new Date(record.incorporatedOn))}, ${age} (Companies House)`, status: "unknown", how: "none", info: true } });
  }
  for (const warning of record.warnings.filter((w) => w !== "Proposal to strike off")) {
    out.push({ area: "G03", item: { label: `Companies House shows: ${warning.toLowerCase()}. Funders check filings, so file it before applying.`, status: "unknown", how: "none" } });
  }
  return out;
}

/**
 * A rule that sets a minimum trading history, judged against the business's trading start
 * (or, failing that, its incorporation date). Null when the rule sets none or no date is known.
 */
function tradingVerdict(rule: string, input: FitAreasInput): Pick<FitAreaItem, "label" | "status" | "how"> | null {
  const needed = minimumTradingMonths(rule);
  if (needed == null) return null;
  const started = asDate(input.profile?.tradingStartDate) ?? asDate(input.companyRecord?.incorporatedOn);
  if (!started) return null;
  const months = monthsBetween(started);
  const basis = asDate(input.profile?.tradingStartDate) ? "since you started trading" : "since incorporation";
  const ask = needed % 12 === 0 ? `${needed / 12} year${needed === 12 ? "" : "s"}` : `${needed} months`;
  return months >= needed
    ? { label: `Needs ${ask} of trading: you have ${months} months ${basis}`, status: "pass", how: "none" }
    : { label: `Needs ${ask} of trading: you have ${months} months ${basis}`, status: "fail", how: "none" };
}

/** Areas whose funder rules are information to read, not questions about the business. */
const INFO_AREAS = new Set<FitAreaId>(["G05", "G08", "G10", "G11", "G12"]);

/** The most a business said it can put in itself, as a share of costs, or null when unknown. */
function coFundingCeiling(capacity: unknown): number | null {
  const text = String(capacity ?? "").toLowerCase();
  if (!text || /not sure|in-kind/.test(text)) return null;
  if (/none/.test(text)) return 0;
  if (/50%\+/.test(text)) return 100;
  const numbers = text.match(/\d+/g)?.map(Number) ?? [];
  return numbers.length ? Math.max(...numbers) : null;
}

const DAY = 86_400_000;
/** Decisions and payment commonly take this long after a call closes. */
const PAYMENT_LEAD_DAYS = 120;

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function shortDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const PAID_IN_ARREARS = /paid in arrears|in arrears|reimburs|claim (?:it )?back|retrospective(?:ly)? claim|pay(?:s|ment)? (?:is )?(?:made )?(?:on|after) (?:evidence of )?(?:defrayed |actual )?spend/i;
const ASKS_GUARANTEE = /personal guarantee|personally guarantee|director'?s? guarantee/i;
const NO_GUARANTEE = /\b(?:no|without(?: a| any)?|not (?:need|require)(?: a| any)?|doesn'?t (?:need|require)(?: a| any)?)\s+personal guarantees?/i;

/**
 * The business's own terms against the grant: when the money is needed, whether a personal
 * guarantee is acceptable, and whether they can pay first and claim back.
 */
function termItems(input: FitAreasInput): Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> {
  const profile = input.profile;
  const terms = input.reading?.terms ?? {};
  const text = String(input.grant?.text ?? "");
  const out: Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> = [];
  const info = (area: FitAreaId, label: string, quote: string) => out.push({ area, item: { label: `${label}: ${shortLabel(quote)}`, rule: quote, status: "unknown", how: "none", info: true } });

  // What the funder's page says about the application and its obligations: shown as written.
  if (terms.documents) info("G10", "Documents", terms.documents.quote);
  if (terms.fees) info("G11", "Fees", terms.fees.quote);
  if (terms.reporting) info("G11", "Reporting", terms.reporting.quote);
  if (terms.clawback) info("G11", "Clawback", terms.clawback.quote);
  if (terms.interestRate) info("G09", "Interest", terms.interestRate.quote);
  if (terms.repaymentTerm) info("G09", "Repayment", terms.repaymentTerm.quote);
  if (!profile) return out;

  // Timing: the money has to arrive by the business's date. The funder's own decision and
  // payment times are used when its page states them.
  const neededBy = asDate(profile.fundingNeededBy);
  const closes = asDate(input.grant?.deadline);
  const decisionDays = terms.decisionTime?.days;
  const paymentDays = terms.paymentTime?.days;
  const statedLead = decisionDays != null || paymentDays != null;
  const leadDays = statedLead ? (decisionDays ?? 30) + (paymentDays ?? 30) : PAYMENT_LEAD_DAYS;
  const leadSource = statedLead
    ? [terms.decisionTime && `decisions take ${terms.decisionTime.value}`, terms.paymentTime && `payment ${terms.paymentTime.value}`].filter(Boolean).join(", ")
    : "decisions and payment often take 2 to 4 months";
  if (!neededBy) {
    out.push({ area: "G08", item: { label: "When you need the money", status: "unknown", how: "profile", profileStep: 4, profileField: "fundingNeededBy" } });
  } else if (closes && closes.getTime() > neededBy.getTime()) {
    out.push({ area: "G08", item: { label: `Closes ${shortDate(closes)}, after the ${shortDate(neededBy)} you need the money by`, status: "fail", how: "none" } });
  } else if (closes && (neededBy.getTime() - closes.getTime()) / DAY >= leadDays) {
    out.push({ area: "G08", item: { label: `Closes ${shortDate(closes)}, leaving time before ${shortDate(neededBy)} (${leadSource})`, status: "pass", how: "none" } });
  } else {
    out.push({
      area: "G08",
      item: {
        label: closes
          ? `Closes ${shortDate(closes)}, and ${leadSource}, so the money may arrive after ${shortDate(neededBy)}. Ask the funder when awards are paid.`
          : `Ask the funder how long decisions and payment take: you need the money by ${shortDate(neededBy)}.`,
        status: "unknown",
        how: "none",
      },
    });
  }

  // Guarantees: only where the funding is repayable or the funder raises them.
  const pg = terms.personalGuarantee?.kind;
  const asksGuarantee = pg === "required" || (pg == null && ASKS_GUARANTEE.test(text) && !NO_GUARANTEE.test(text));
  const noGuarantee = pg === "not_required" || (pg == null && NO_GUARANTEE.test(text));
  if (input.repayable || pg != null || ASKS_GUARANTEE.test(text)) {
    const choice = String(profile.personalGuarantee ?? "").trim();
    if (noGuarantee) {
      out.push({ area: "G06", item: { label: "No personal guarantee is needed", rule: terms.personalGuarantee?.quote, status: "pass", how: "none" } });
    } else if (!choice) {
      out.push({ area: "G06", item: { label: "Whether you would give a personal guarantee", status: "unknown", how: "profile", profileStep: 4, profileField: "personalGuarantee" } });
    } else if (/^no personal guarantee/i.test(choice)) {
      out.push({
        area: "G06",
        item: asksGuarantee
          ? { label: "The funder asks for a personal guarantee, which you said you won't give", rule: terms.personalGuarantee?.quote, status: "fail", how: "none" }
          : { label: "Ask the lender whether a personal guarantee is needed: you said you won't give one", status: "unknown", how: "none" },
      });
    } else if (/consider/i.test(choice)) {
      out.push({ area: "G06", item: { label: "You would consider a personal guarantee", status: "pass", how: "none" } });
    } else {
      out.push({ area: "G06", item: { label: "Decide whether you would give a personal guarantee", status: "unknown", how: "profile", profileStep: 4, profileField: "personalGuarantee" } });
    }
  }
  if (terms.security?.kind === "required") {
    out.push({ area: "G06", item: { label: "You can offer the security this funder asks for", rule: terms.security.quote, status: "unknown", how: "answer", key: fitItemKey(terms.security.quote) } });
  }

  // Match funding: the funder's stated share against what the business can put in.
  const share = terms.matchFunding?.percent;
  if (share != null) {
    const ceiling = coFundingCeiling(profile.coFundingCapacity);
    const quote = terms.matchFunding!.quote;
    out.push({
      area: "G07",
      item:
        share === 0
          ? { label: "The grant covers all eligible costs", rule: quote, status: "pass", how: "none" }
          : ceiling == null
            ? String(profile.coFundingCapacity ?? "").trim()
              ? { label: `You must fund ${share}% of costs yourself: check you can`, rule: quote, status: "unknown", how: "none", advice: `You must fund ${share}% of costs yourself: check you can.` }
              : { label: `You must fund ${share}% of costs yourself`, rule: quote, status: "unknown", how: "profile", profileStep: 4, profileField: "coFundingCapacity" }
            : ceiling >= share
              ? { label: `You fund ${share}% of costs, within the up to ${ceiling}% you said you can`, rule: quote, status: "pass", how: "none" }
              : { label: `You must fund ${share}% of costs, more than the ${ceiling}% you said you can`, rule: quote, status: "fail", how: "none" },
    });
  }

  // Cash: a grant paid after you spend needs money up front.
  const timing = terms.paymentTiming?.kind;
  if (timing === "upfront") {
    out.push({ area: "G07", item: { label: "Paid up front", rule: terms.paymentTiming!.quote, status: "pass", how: "none" } });
  } else if (timing === "in_arrears" || (timing == null && PAID_IN_ARREARS.test(text))) {
    const readiness = String(profile.reimbursementReadiness ?? "").trim();
    const rule = terms.paymentTiming?.quote;
    out.push({
      area: "G07",
      item: !readiness || /not sure/i.test(readiness)
        ? { label: "This grant pays after you spend: can you pay first?", rule, status: "unknown", how: "profile", profileStep: 4, profileField: "reimbursementReadiness" }
        : /can pay upfront/i.test(readiness)
          ? { label: "Paid after you spend, and you can pay first and claim back", rule, status: "pass", how: "none" }
          : /advance/i.test(readiness)
            ? { label: "Paid after you spend, but you need the money in advance", rule, status: "fail", how: "none" }
            : { label: "Paid after you spend, and you have limited cash up front: check you can cover costs until the claim is paid", rule, status: "unknown", how: "none" },
    });
  }
  // A term check that stays unresolved already says what to do.
  for (const { item } of out) if (item.status === "unknown" && item.how === "none" && !item.info && !item.advice) item.advice = item.label;
  return out;
}

/**
 * Clashes between the grant's terms and the business's own filed accounts (from its business
 * check): match funding or payment after spending when the accounts show net liabilities or
 * little cash, and loans when they show net liabilities. Flagged as checks, never as fails.
 */
function accountsItems(input: FitAreasInput): Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> {
  const summary = readCheckSummary(input.profile);
  const strain = accountsStrain(summary);
  if (!summary || !strain) return [];
  const terms = input.reading?.terms ?? {};
  const text = String(input.grant?.text ?? "").toLowerCase();
  const accounts = accountsLabel(summary);
  const out: Array<{ area: FitAreaId; item: Omit<FitAreaItem, "how"> & { how: FitItemResolve } }> = [];

  const share = terms.matchFunding?.percent;
  const needsMatch = share != null ? share > 0 : MATCH_FUNDING_WORDING.test(text);
  if (needsMatch) {
    const label = `This grant needs match funding, and ${accounts} show ${strain}`;
    out.push({
      area: "G07",
      item: {
        label,
        rule: terms.matchFunding?.quote,
        status: "unknown",
        how: "none",
        advice: `${label}. Show the funder where your share will come from: a letter from a parent company, investor or lender helps. See your business check.`,
      },
    });
  }
  const timing = terms.paymentTiming?.kind;
  if (timing === "in_arrears" || (timing == null && PAID_IN_ARREARS.test(text))) {
    const label = `This grant pays after you spend, and ${accounts} show ${strain}`;
    out.push({
      area: "G07",
      item: {
        label,
        rule: terms.paymentTiming?.quote,
        status: "unknown",
        how: "none",
        advice: `${label}. Plan how you'll cover the project's costs until each claim is paid. See your business check.`,
      },
    });
  }
  if (input.repayable && summary.netLiabilities) {
    const label = `A lender will see net liabilities in ${accounts}`;
    out.push({
      area: "G09",
      item: { label, status: "unknown", how: "none", advice: `${label}. Expect questions on affordability, and possibly a guarantee or security. See your business check.` },
    });
  }
  return out;
}

/** A short stable id for a check, from its meaningful words, so rewording noise does not orphan an answer. */
export function fitItemKey(text: string): string {
  const basis = tokens(text).sort().join(" ") || text.toLowerCase().trim();
  let hash = 5381;
  for (let index = 0; index < basis.length; index++) hash = ((hash << 5) + hash + basis.charCodeAt(index)) >>> 0;
  return hash.toString(36);
}

const CLASSIFIERS: Array<{ area: FitAreaId; pattern: RegExp }> = [
  { area: "G01", pattern: /^applicant types?:|\baged? \d|years? of age|\bover 1[68]\b/i },
  { area: "G02", pattern: /^sectors?:/i },
  { area: "G06", pattern: /personal guarantee|\bsecurity\b|collateral|debenture|charge over/i },
  { area: "G07", pattern: /match(ed)?[- ]fund|co-?fund|own contribution|\d{1,3}\s?% of (the )?(project|eligible|total) costs?|reimburs|in arrears|claim back|upfront|deposit/i },
  { area: "G09", pattern: /\brepay|affordab|monthly revenue|minimum (revenue|turnover) of|credit (check|score|history|record)/i },
  { area: "G11", pattern: /interest rate|\bfees?\b|reporting|monitoring|claw ?back|intellectual property|\bIP rights?\b|publicity|\baudit|terms and conditions|record[- ]keeping/i },
  { area: "G10", pattern: /\bappl(y|ication)s?\b.*\b(form|portal|per|only|must be|submitted|reuse)|one application|submit|business plan|\bpitch\b|interview|letter of support|supporting documents?|proposal must be|expression of interest/i },
  { area: "G08", pattern: /deadline|clos(es|ing) (on|date)|start (by|on|before|no later)|finish by|complete(d)? by|end by|duration|\b\d{1,2}\s?(-|to|and)\s?\d{1,2} months|within \d+ (months|weeks)/i },
  { area: "G05", pattern: /[£€$]\s?\d|\b(gbp|eur|usd)\s?\d|costs? (must be )?(between|of at least|up to)|maximum (grant|award)|grant (size|value|amount)|funding (rate|range|amount)/i },
  { area: "G03", pattern: /not eligible|ineligible|exclu|insolven|bankrupt|sanction|previous(ly)? (funded|received|awarded|submitted)|already (received|funded)|outstanding (payments?|debts?|compliance)|compliance issues|subsid(y|ies)|de minimis|state aid|good standing|conflict of interest|must not (be|have)|\bnon-[a-z]/i },
  { area: "G04", pattern: /\bprojects?\b|activit|\bspend|used (for|to)|\bpurpose|focus(ed|es)? on|must (develop|deliver|demonstrate|involve|address|show)|\bthemes?\b|technology readiness|\bTRL\b|research|innovati|collaborat|consorti|\bpartners?\b|feasibility|prototype|clinical trial|subcontract/i },
  { area: "G02", pattern: /\bSMEs?\b|\b(micro|small|medium)[- ]sized\b|\bsmall (business|compan)|start-?ups?|early[- ]stage|scale-?ups?|\btrading\b|turnover|\brevenue\b|employees?|\bstaff\b|headcount|years? (old|trading|established|in business)|\bsectors?\b|\bindustr(y|ies)\b|growth potential|\bsize\b|pre-revenue|full-time/i },
  { area: "G01", pattern: /based in|located|registered|\b(UK|U\.K\.|United Kingdom|England|Scotland|Wales|Northern Ireland|Ireland|EU|Europe(an)?|US|USA)\b|\bregions?\b|\bcounty\b|council|borough|\bcompan(y|ies)\b|limited|charit(y|ies)|\bCIC\b|legal (entity|form|structure)|applicants? must be|public sector|non-profit|private sector|individuals?|organisations?|universit|residen(t|ce)/i },
];

/** Which fit area a published rule belongs to. Project scope is the fallback. */
export function classifyRule(text: string): FitAreaId {
  const rule = text.trim();
  for (const { area, pattern } of CLASSIFIERS) if (pattern.test(rule)) return area;
  return "G04";
}

const STOP_WORDS = new Set([
  "must", "should", "will", "have", "with", "from", "that", "this", "their", "applicant", "applicants", "project", "projects",
  "being", "been", "are", "the", "and", "for", "not", "any", "all", "its", "your", "business", "businesses", "company",
  "in", "of", "to", "or", "be", "an", "is", "on", "by", "at", "as", "a",
]);

function tokens(text: string): string[] {
  return [...new Set(text.toLowerCase().replace(/[^a-z0-9£€$%]+/g, " ").split(" ").filter((word) => word.length >= 2 && !STOP_WORDS.has(word)))];
}

/** A check about "this grant" depends on the grant, so an answer to it never carries to another. */
const GRANT_RELATIVE = /\bthis (grant|funder|scheme|programme|program|competition|fund|call)\b/i;

const UK_PLACE = /\b(uk|u\.k\.|united kingdom|great britain|britain|england|scotland|wales|northern ireland)\b/i;
/** Places a UK business is in. "EU" and "member states" are not: the UK left the EU. */
const UK_RULE_PLACES = /\b(uk|u\.k\.|united kingdom|great britain|britain|europe)\b/i;
const NOT_UK = /\b(eu|e\.u\.|european union|member states?|eea|schengen|horizon europe associated)\b/i;
/** Narrower places, which the area-served check judges instead. */
const SUB_UK = /\b(england|scotland|wales|northern ireland|london|county|council|city|region|borough|shire|local)\b/i;

/**
 * A funder rule that only asks where the business is ("must operate in the UK or Europe"),
 * judged from the Business DNA. Returns the place it was judged from, or null to leave it open.
 */
export function locationRuleMet(rule: string, profile?: Record<string, unknown> | null): string | null {
  if (!profile) return null;
  const text = rule.toLowerCase();
  if (!/\b(located|based|operat\w*|registered|established|incorporated|headquartered|trading|resident)\b[^.]{0,30}\bin\b/.test(text)) return null;
  if (!UK_RULE_PLACES.test(text) || NOT_UK.test(text) || SUB_UK.test(text)) return null;
  // Anything else in the rule (a sector, a size, an age) needs the business's own answer.
  const rest = text
    .replace(new RegExp(UK_RULE_PLACES.source, "gi"), " ")
    .replace(/\b(applicants?|businesses|business|companies|company|organisations?|organizations?|smes?|must|be|is|are|the|a|an|or|and|in|located|based|operat\w*|registered|established|incorporated|headquartered|trading|resident|eligible|only|within|to|apply|either|europe|european countries|countries)\b/g, " ")
    .replace(/[^a-z]+/g, " ")
    .trim();
  if (rest.length > 0) return null;
  const where = [profile.location, profile.country, profile.region].map((value) => String(value ?? "").trim()).find((value) => UK_PLACE.test(value));
  return where ?? null;
}

/**
 * The business's answer to this check on another grant. The same standard question has the same
 * key everywhere; a funder's own rule matches only when the wording is almost the same, since
 * funders word spending and eligibility rules differently.
 */
export function findEarlierAnswer(
  key: string,
  rule: string | null,
  earlier?: EarlierFitAnswer[],
): (FitAnswerSuggestion & { exact: boolean }) | null {
  if (!earlier?.length) return null;
  const pick = (found: EarlierFitAnswer | undefined, exact = false) =>
    found ? { ok: found.ok, grantId: found.grantId, grantName: found.grantName, exact } : null;
  const exact = earlier.find((answer) => answer.key === key && !GRANT_RELATIVE.test(answer.text ?? ""));
  if (exact) return pick(exact, true);
  if (!rule) return null;
  const ruleTokens = tokens(rule);
  if (ruleTokens.length < 4) return null;
  return pick(
    earlier.find((answer) => {
      if (!answer.text || GRANT_RELATIVE.test(answer.text)) return false;
      const other = tokens(answer.text);
      const shared = ruleTokens.filter((word) => other.includes(word)).length;
      return shared >= 4 && shared / Math.max(ruleTokens.length, other.length) >= 0.8;
    }),
  );
}

/** True when a scored criterion is about the same thing as a published rule. */
export function sameCriterion(rule: string, criterion: string): boolean {
  const ruleTokens = tokens(rule);
  if (ruleTokens.length === 0) return false;
  const other = new Set(tokens(criterion));
  const shared = ruleTokens.filter((word) => other.has(word)).length;
  return shared >= 2 && shared / ruleTokens.length >= 0.6;
}

/** True when two published rules say the same thing in different words. */
function sameRule(a: string, b: string): boolean {
  const [first, second] = [tokens(a), tokens(b)];
  if (first.length === 0 || second.length === 0) return false;
  const shared = first.filter((word) => second.includes(word)).length;
  return shared / Math.min(first.length, second.length) >= 0.75 && shared >= Math.min(2, first.length, second.length);
}

/**
 * Words that only restate what the summary checks already cover: where the applicant is and
 * what kind and size of organisation it is. A rule made only of these ("Open to UK
 * businesses", "Applicant types: SME, Startup") adds no new condition, so it takes the status
 * of those checks. Any other word ("accelerator", "university", "retail") is a real condition.
 */
const GENERIC_RULE_WORDS = new Set([
  "uk", "united", "kingdom", "registered", "open", "apply", "can", "eligible", "includes", "include", "including", "types", "type",
  "regions", "region", "sme", "smes", "startup", "startups", "start", "up", "ups", "small", "medium", "sized", "enterprises", "enterprise",
  "companies", "organisations", "organisation", "private", "sector", "limited", "based", "located",
]);
function restatesSummaryChecks(rule: string): boolean {
  const words = tokens(rule);
  // "Start-ups and SMEs" is a broad list; "must be a start-up" alone is a condition on stage.
  const startUpOnly = words.some((word) => /^start(up|ups)?$/.test(word)) && !words.some((word) => /^smes?$/.test(word));
  return words.length > 0 && !startUpOnly && words.every((word) => GENERIC_RULE_WORDS.has(word));
}

const fromFitStatus = (status: FitStatus): AreaStatus => (status === "met" ? "pass" : status === "fail" ? "fail" : "unknown");

/**
 * An area's status from its checks, following the matrix's roll-up: any fail fails the area,
 * any unresolved check leaves it unresolved, and an area with no checks is unresolved unless
 * it does not apply.
 */
export function rollUp(items: FitAreaItem[], applicable = true): AreaStatus {
  if (!applicable) return "na";
  // Information items are shown, never judged.
  const judged = items.filter((item) => !item.info);
  const live = judged.filter((item) => item.status !== "na");
  if (judged.length > 0 && live.length === 0) return "na";
  if (live.length === 0) return "unknown";
  if (live.some((item) => item.status === "fail")) return "fail";
  if (live.some((item) => item.status === "unknown")) return "unknown";
  return "pass";
}

function shortLabel(rule: string): string {
  const text = rule.replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
  return text.length > 90 ? `${text.slice(0, 87).trimEnd()}…` : text;
}

/** A statement of how much is on offer, as opposed to a limit on project costs. */
const AWARD_SIZE = /^(funding|grants?|awards?|loans?|up to|maximum (grant|award|funding))\b[^.]*[£€$]\s?\d/i;

/** Sort a grant's published rules and the business's fit checks into the twelve areas. */
export function deriveFitAreas(input: FitAreasInput): FitAreasResult {
  const items = new Map<FitAreaId, FitAreaItem[]>(FIT_AREAS.map((area) => [area.id, []]));
  const answers = input.answers ?? {};
  const add = (area: FitAreaId, item: Omit<FitAreaItem, "how"> & { how?: FitItemResolve }) => {
    // The same sentence from the funder's page is shown once, wherever it was first placed.
    if (item.info && item.rule && [...items.values()].flat().some((other) => other.rule && sameRule(other.rule, item.rule!))) return;
    const how = item.how ?? (item.rule ? "answer" : "profile");
    const key = how === "answer" ? item.key ?? fitItemKey(item.rule ?? item.label) : undefined;
    const answer = key != null ? answers[key] : undefined;
    // The user's own answer settles a check the listing could not. It never overrides a check
    // that already passed or failed on the evidence.
    // "Not yet" on the funder's written confirmation leaves it to check; it never stops a grant.
    const settled = answer != null && item.status === "unknown" && !(key === WRITTEN_CONFIRMATION_KEY && answer === false);
    // A rule about where the business is, judged from the Business DNA: no question needed.
    const place = !settled && item.status === "unknown" && item.rule && !item.exclusion ? locationRuleMet(item.rule, input.profile) : null;
    if (place) {
      items.get(area)!.push({ ...item, how: "none", key, status: "pass", fromProfile: place });
      return;
    }
    // The business's answer on another grant: the identical funder rule is settled by it; a rule
    // worded almost the same is only suggested. Questions about "this grant" never carry over.
    const earlier =
      !settled && how === "answer" && key != null && key !== WRITTEN_CONFIRMATION_KEY && item.status === "unknown" && !GRANT_RELATIVE.test(item.rule ?? item.question ?? item.label)
        ? findEarlierAnswer(key, item.rule ?? null, input.earlierAnswers)
        : null;
    const carried = earlier?.exact ? earlier : null;
    items.get(area)!.push({
      ...item,
      how,
      key,
      ...(settled ? { status: answer ? "pass" : "fail", answered: true } : {}),
      ...(carried ? { status: carried.ok ? "pass" : "fail", answered: true, answeredOn: carried.grantName } : {}),
      ...(earlier && !carried ? { suggestion: { ok: earlier.ok, grantId: earlier.grantId, grantName: earlier.grantName } } : {}),
    });
  };

  // The checks already worked out for the summary card.
  for (const item of input.checks?.keyItems ?? []) {
    const status = fromFitStatus(item.status);
    const source = KEY_ITEM_SOURCES[/area( served)?$/i.test(item.label) ? "Area served" : item.label];
    // A detail missing from the Business DNA is a profile gap; one that is there becomes a question.
    const missingDetail = source && input.profile != null && !source.fields.some((field) => hasValue(input.profile?.[field]));
    const settle = source
      ? missingDetail || input.profile == null
        ? { how: "profile" as const, profileStep: source.step, profileField: source.field }
        : { how: "answer" as const, key: fitItemKey(source.question), question: source.question }
      : {};
    if (/area( served)?$/i.test(item.label) || item.label === "Organisation type") add("G01", { label: item.label, status, ...settle });
    else if (item.label === "Trading history" || item.label === "Size and revenue") add("G02", { label: item.label, status, ...settle });
    else if (item.label === "Permitted spending") add("G04", { label: item.label, status, ...settle });
    else if (item.label === "Award covers target") add("G05", { label: item.label, status, ...settle });
    // The funder's own page, when it states a share, replaces this guess from the listing.
    else if (item.label === "No match funding") { if (!input.reading?.terms.matchFunding) add("G07", { label: item.label, status, ...settle }); }
    else if (item.label === "Deadline open" || item.label === "Open all year") add("G08", { label: item.label, status, how: "none" });
    else if (item.label === "Not repayable") {
      // Repayable finance is screened in the security and affordability areas below.
    } else add("G05", { label: item.label, status });
  }

  // The company check already screens for published rules that exclude this business.
  if (input.checks) {
    const status = fromFitStatus(input.checks.company.status);
    add("G03", { label: status === "pass" ? "No published rule excludes you" : input.checks.company.reason || "Rules on who can apply", status, how: "none" });
  }

  // The funder's own rules. A rule is supported only when the scoring found the business meets
  // it. Anything else stays unresolved: a specific rule is never assumed to be met.
  const kept: string[] = [];
  // Rules read from the funder's own page come first: they carry the sentence they came from.
  for (const rule of input.reading?.rules ?? []) {
    if (kept.some((other) => sameRule(rule.text, other) || sameRule(rule.quote, other))) continue;
    kept.push(rule.text, rule.quote);
    if (INFO_AREAS.has(rule.area) && !rule.exclusion) {
      add(rule.area, { label: shortLabel(rule.quote), rule: rule.quote, status: "unknown", how: "none", info: true });
      continue;
    }
    const supported = input.met.some((criterion) => sameCriterion(rule.text, criterion)) && !input.missing.some((criterion) => sameCriterion(rule.text, criterion));
    // A rule about project length or dates is timing information, whatever area it was filed in.
    if (!rule.exclusion && /\b(months?|weeks?|years?|start date|end date|duration|run for|last for|complete(?:d)? by)\b/i.test(rule.quote) && ["G01", "G02"].includes(rule.area)) {
      add("G08", { label: shortLabel(rule.quote), rule: rule.quote, status: "unknown", how: "none", info: true });
      continue;
    }
    const trading = !rule.exclusion ? tradingVerdict(rule.quote, input) : null;
    if (trading) {
      add("G02", { ...trading, rule: rule.quote });
      continue;
    }
    const area: FitAreaId = rule.exclusion ? "G03" : rule.area;
    add(area, {
      label: rule.exclusion ? `Not open to: ${shortLabel(rule.quote)}` : shortLabel(rule.quote),
      status: supported && !rule.exclusion ? "pass" : "unknown",
      rule: rule.quote,
      exclusion: rule.exclusion,
    });
  }
  const published = [
    ...input.rules.map((rule) => ({ rule, exclusion: false })),
    ...input.exclusions.map((rule) => ({ rule, exclusion: true })),
  ];
  for (const { rule, exclusion } of published) {
    const text = String(rule ?? "").replace(/\s+/g, " ").trim();
    if (text.length < 4 || tokens(text).length === 0 || kept.some((other) => sameRule(text, other))) continue;
    kept.push(text);
    const supported = input.met.some((criterion) => sameCriterion(text, criterion)) && !input.missing.some((criterion) => sameCriterion(text, criterion));
    const trading = !exclusion ? tradingVerdict(text, input) : null;
    if (trading) {
      add("G02", { ...trading, rule: text });
      continue;
    }
    const area = exclusion ? "G03" : classifyRule(text);
    // A published award size is already judged by the funding check ("Award covers target").
    const fundingCheck = area === "G05" ? items.get("G05")!.find((item) => !item.rule) : undefined;
    add(area, {
      label: exclusion ? `Not open to: ${shortLabel(text)}` : shortLabel(text),
      status: exclusion
        ? "unknown"
        : fundingCheck && AWARD_SIZE.test(text)
          ? fundingCheck.status
          : supported
            ? "pass"
            : (area === "G01" || area === "G02") && restatesSummaryChecks(text)
              ? rollUp(items.get(area)!.filter((item) => !item.rule))
              : "unknown",
      rule: text,
      exclusion,
    });
  }

  // The company's public record at Companies House.
  for (const { area, item } of companyItems(input)) add(area, item);
  // The business's own terms: timing, guarantees, paying first.
  for (const { area, item } of termItems(input)) add(area, item);
  // Clashes with the business's own filed accounts, from its business check.
  for (const { area, item } of accountsItems(input)) add(area, item);
  if (input.repayable) {
    // Without a profile to read terms from, the guarantee is put to the business directly.
    if (!input.profile) add("G06", { label: "A personal guarantee or security is acceptable to you", status: "unknown", how: "answer" });
    add("G09", { label: "You can afford the repayments", status: "unknown", how: "answer" });
  }
  // The last step: the funder's own written confirmation, recorded by the business.
  add("G12", { label: "Written confirmation from the funder", question: "The funder has confirmed in writing that you can apply or have an award", status: "unknown", how: "answer", key: WRITTEN_CONFIRMATION_KEY });

  const areas: FitArea[] = FIT_AREAS.map((area) => {
    const areaItems = items.get(area.id)!;
    // Security and affordability only apply to repayable finance, unless a rule mentions them.
    const applicable = !(["G06", "G09"].includes(area.id) && !input.repayable && areaItems.length === 0);
    const status = rollUp(areaItems, applicable);
    const failed = areaItems.find((item) => item.status === "fail" && !item.info);
    // Lead with a published rule when there is one: it is more useful than a general prompt.
    const judged = areaItems.filter((item) => !item.info);
    const open = judged.find((item) => item.status === "unknown" && item.rule) ?? judged.find((item) => item.status === "unknown");
    const action: FitNextAction | null =
      status === "fail"
        ? { text: `Stops here: ${failed?.rule ?? failed?.question ?? failed?.label ?? area.name}`, how: failed?.answered ? "answer" : "none", key: failed?.answered ? failed.key : undefined, exclusion: failed?.exclusion }
        : status === "unknown"
          ? open?.how === "answer"
            ? { text: open.rule ? shortLabel(open.rule) : open.question ?? open.label, how: "answer", key: open.key, exclusion: open.exclusion }
            : open?.how === "profile"
              ? { text: `${open.label}: add this to your Business DNA so we can check it.`, how: "profile", profileStep: open.profileStep, profileField: open.profileField }
              : { text: open?.advice ?? area.unresolved, how: "none" }
          : null;
    // A documents term from the funder's page says exactly what the application needs.
    const documents = area.id === "G10" ? input.reading?.terms.documents?.value : undefined;
    return {
      id: area.id,
      name: area.name,
      group: area.group,
      status,
      items: areaItems,
      action: action ? { ...action, area: area.id } : null,
      proof: documents ? `The application form, and: ${documents}` : AREA_PROOF[area.id],
      proofHeld: input.answers?.[proofKey(area.id)] === true,
    };
  });

  const counts: Record<AreaStatus, number> = { pass: 0, unknown: 0, fail: 0, na: 0 };
  for (const area of areas) counts[area.status] += 1;

  const failedAreas = areas.filter((area) => area.status === "fail");
  const openBeforeApplying = areas.filter((area) => area.status === "unknown" && area.group !== "application");
  const confirmed = areas.find((area) => area.id === "G12")?.status === "pass";
  const decision: FitDecision = failedAreas.length > 0 ? "stop" : openBeforeApplying.length > 0 ? "check" : confirmed ? "confirmed" : "ready";
  const decisionReason =
    decision === "confirmed"
      ? "The funder has confirmed it in writing, and nothing we hold rules you out."
      : decision === "stop"
      ? `${failedAreas.map((area) => area.name).join(" and ")} ${failedAreas.length === 1 ? "rules" : "rule"} this out as things stand.`
      : decision === "check"
        ? `Nothing rules you out. ${openBeforeApplying.length} ${openBeforeApplying.length === 1 ? "area needs" : "areas need"} checking before you spend time applying.`
        : "Your company and the money both fit. What is left is the application itself.";

  const ordered = [...failedAreas, ...openBeforeApplying, ...areas.filter((area) => area.status === "unknown" && area.group === "application")];
  const nextActions = ordered.map((area) => area.action).filter((action): action is FitNextAction => action != null).slice(0, 3);
  const open = areas.flatMap((area) => area.items).filter((item) => item.status === "unknown" && !item.info);

  return {
    areas,
    decision,
    decisionReason,
    counts,
    nextActions,
    // The funder's written confirmation is the last step, not a question to answer now.
    toAnswer: open.filter((item) => item.how === "answer" && item.key !== WRITTEN_CONFIRMATION_KEY).length,
    profileGaps: open.filter((item) => item.how === "profile").length,
  };
}
