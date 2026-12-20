/**
 * The "before you apply" business check: what public records say about a company, rated and
 * explained, modelled on how Innovate UK Business Growth advisers prepare for a first meeting.
 */

export type Rating = "green" | "amber" | "red" | "info";

export type CheckSection = "company" | "accounts" | "ownership" | "grants" | "ip" | "website";

/** One finding from a public record. Every fact names the record it came from. */
export type CheckFact = {
  id: string;
  section: CheckSection;
  label: string;
  /** The finding in plain words, e.g. "Net liabilities of £779,697 at 31 December 2025". */
  value: string;
  rating: Rating;
  /** Why the rating, when it is not green or info. */
  why?: string;
  source: { name: string; url: string };
};

export type Officer = { name: string; role: string; appointedOn: string | null; resignedOn: string | null; active: boolean };
export type ControlPerson = { name: string; active: boolean; notifiedOn: string | null; ceasedOn: string | null; control: string[] };
export type Charge = { description: string; createdOn: string | null; status: "outstanding" | "satisfied" | "part-satisfied"; satisfiedOn: string | null; lender: string | null };
export type Filing = { date: string | null; type: string; description: string; accountsXhtmlUrl: string | null };

export type AccountsFigures = {
  /** Balance-sheet date of the latest accounts. */
  periodEnd: string;
  priorPeriodEnd: string | null;
  netAssets: number | null;
  priorNetAssets: number | null;
  cash: number | null;
  priorCash: number | null;
  currentAssets: number | null;
  currentLiabilities: number | null;
  netCurrentAssets: number | null;
  employees: number | null;
  turnover: number | null;
  accountsType: string | null;
  sourceUrl: string;
};

/** Written by AI from the facts only; each item names the fact ids it rests on. */
export type CheckAnalysis = {
  summary: string;
  risks: Array<{ title: string; detail: string; factIds: string[] }>;
  supportRoutes: Array<{ title: string; detail: string; factIds: string[] }>;
  questions: Array<{ question: string; factIds: string[] }>;
};

export type CheckAudience = "self" | "adviser";

/** Key traits copied to the business profile so matching can read them cheaply. */
export type CheckSummary = {
  checkedAt: string;
  companyNumber: string;
  netLiabilities: boolean;
  lowCash: boolean;
  overdueFilings: boolean;
  outstandingCharges: number;
  hasPastGrants: boolean;
  accountsPeriodEnd: string | null;
  /** The values behind the facts, kept with the check to fill a Business DNA. Not copied to the profile. */
  record?: CheckRecord;
};

/** Public-record values a Business DNA can be filled from. */
export type CheckRecord = {
  companyType: string | null;
  incorporatedOn: string | null;
  registeredOffice: string | null;
  sic: string[];
  employees: number | null;
  turnover: number | null;
  accountsPeriodEnd: string | null;
  awards: Array<{ title: string; funder: string; startYear: number | null; endYear: number | null; companyGrant: number | null; lead: boolean }>;
};

export type BusinessCheckResult = {
  companyNumber: string;
  companyName: string;
  audience: CheckAudience;
  checkedAt: string;
  facts: CheckFact[];
  analysis: CheckAnalysis | null;
  /** Records that could not be read, said plainly rather than guessed. */
  gaps: string[];
  summary: CheckSummary;
};
