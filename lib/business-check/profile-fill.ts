/**
 * Fill a Business DNA from a business check: public-record values the profile is missing, and
 * the ones where the profile says something different, for the business to choose.
 */
import type { BusinessCheckResult, CheckRecord } from "@/lib/business-check/types";

export type ProfileFillField =
  | "businessName"
  | "registrationNumber"
  | "legalStructure"
  | "incorporationDate"
  | "tradingStartDate"
  | "location"
  | "registeredAddress"
  | "sector"
  | "employeeCount"
  | "previousGrantExperience"
  | "previousGrants";

export type ProfileFill = {
  field: ProfileFillField;
  label: string;
  /** What the public record says, ready to save. */
  value: string | number;
  /** The profile's current value, for a difference. */
  current: string | number | null;
  /** Where the value came from, in plain words. */
  source: string;
  /** Business DNA step and field, for a link to check it. */
  step: number;
};

export type ProfileFillPlan = { fill: ProfileFill[]; differs: ProfileFill[] };

const COMPANY_TYPES: Array<[RegExp, string]> = [
  [/limited liability partnership/i, "Limited liability partnership"],
  [/community interest/i, "Community interest company"],
  [/charitable incorporated|registered charity/i, "Charity"],
  [/private limited|public limited|\blimited\b|\bltd\b|\bplc\b/i, "Limited company"],
];

/** "Private limited company" → "Limited company"; null when no profile option fits. */
export function legalStructureFor(companyType: string | null): string | null {
  if (!companyType) return null;
  return COMPANY_TYPES.find(([pattern]) => pattern.test(companyType))?.[1] ?? null;
}

/** "Unit 4, Park Road, Bristol, BS1 5TR" → "Bristol, UK": the town before the postcode. */
export function townFrom(address: string | null): string | null {
  if (!address) return null;
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const postcode = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
  const withoutPostcode = parts.filter((part) => !postcode.test(part) && !/^(united kingdom|england|scotland|wales|northern ireland|uk)$/i.test(part));
  const town = withoutPostcode[withoutPostcode.length - 1];
  return town && /^[A-Za-z][A-Za-z .'-]{1,40}$/.test(town) ? `${town}, UK` : null;
}

const money = (value: number) => `£${Math.round(value).toLocaleString("en-GB")}`;

/** One line per past award, newest first, as it would be written on an application. */
export function awardsText(awards: CheckRecord["awards"]): string | null {
  if (awards.length === 0) return null;
  return [...awards]
    .sort((a, b) => (b.startYear ?? 0) - (a.startYear ?? 0))
    .map((award) => {
      const years = award.startYear ? (award.endYear && award.endYear !== award.startYear ? `${award.startYear}–${award.endYear}` : `${award.startYear}`) : "";
      const share = award.companyGrant != null ? `, ${money(award.companyGrant)} to us` : "";
      return `${award.funder}: ${award.title}${years ? ` (${years}${award.lead ? ", lead" : ""}${share})` : share}`;
    })
    .join("\n");
}

const blank = (value: unknown) => value == null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);

function same(a: unknown, b: string | number): boolean {
  if (typeof b === "number") return Number(a) === b;
  const norm = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(a) === norm(b);
}

/**
 * What the check can add to the profile. A field already holding the same value is left out; an
 * empty one is filled; a different one is offered for the business to choose. Nothing here saves.
 */
export function profileUpdatesFromCheck(check: Pick<BusinessCheckResult, "companyNumber" | "companyName" | "summary" | "checkedAt">, profile: Record<string, unknown>): ProfileFillPlan {
  const record = check.summary.record;
  const checked = new Date(check.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const ch = `Companies House, checked ${checked}`;
  const accounts = `Filed accounts${record?.accountsPeriodEnd ? ` to ${new Date(record.accountsPeriodEnd).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}`;
  const proposals: Array<Omit<ProfileFill, "current"> & { fillOnly?: boolean }> = [];
  const add = (item: Omit<ProfileFill, "current"> & { fillOnly?: boolean }) => proposals.push(item);

  add({ field: "registrationNumber", label: "Company number", value: check.companyNumber, source: ch, step: 1 });
  // A trading name is often shorter than the registered one: offered only where the profile has none.
  add({ field: "businessName", label: "Business name", value: check.companyName, source: ch, step: 1, fillOnly: true });
  if (record) {
    const structure = legalStructureFor(record.companyType);
    if (structure) add({ field: "legalStructure", label: "Legal structure", value: structure, source: ch, step: 1 });
    if (record.incorporatedOn) {
      add({ field: "incorporationDate", label: "Incorporation date", value: record.incorporatedOn, source: ch, step: 1 });
      add({ field: "tradingStartDate", label: "Trading start date", value: record.incorporatedOn, source: `${ch} (incorporation date)`, step: 1, fillOnly: true });
    }
    if (record.registeredOffice) add({ field: "registeredAddress", label: "Registered address", value: record.registeredOffice, source: ch, step: 1 });
    const town = townFrom(record.registeredOffice);
    // Where the business works may not be its registered office, so this only fills a gap.
    if (town) add({ field: "location", label: "Location", value: town, source: `${ch} (registered office)`, step: 1, fillOnly: true });
    if (record.sic.length) add({ field: "sector", label: "Sector", value: record.sic.join("; "), source: `${ch} (SIC codes)`, step: 2, fillOnly: true });
    if (record.employees != null) add({ field: "employeeCount", label: "Employees", value: record.employees, source: `${accounts} (average for the year)`, step: 3 });
    if (record.awards.length) {
      add({ field: "previousGrantExperience", label: "Grant experience", value: "Previously awarded", source: "UKRI Gateway to Research", step: 3 });
      add({ field: "previousGrants", label: "Previous grants", value: awardsText(record.awards)!, source: "UKRI Gateway to Research", step: 3, fillOnly: true });
    }
  }

  const plan: ProfileFillPlan = { fill: [], differs: [] };
  for (const { fillOnly, ...item } of proposals) {
    const current = profile[item.field];
    if (blank(current)) plan.fill.push({ ...item, current: null });
    else if (!fillOnly && !same(current, item.value)) plan.differs.push({ ...item, current: typeof current === "number" ? current : String(current) });
  }
  return plan;
}

/** The profile columns to write: every fill, and only the differences the business chose. */
export function profileUpdateRow(plan: ProfileFillPlan, accept: string[]): Record<string, string | number> {
  const chosen = new Set(accept);
  const row: Record<string, string | number> = {};
  for (const item of plan.fill) row[item.field] = item.value;
  for (const item of plan.differs) if (chosen.has(item.field)) row[item.field] = item.value;
  return row;
}
