/**
 * Funding that has no closing date because it is open all year.
 *
 * A grant with no deadline is normally held back, because it may have closed. Three kinds of
 * evidence let one through, and it is then shown as "Open all year":
 *   1. it is a scheme on the verified list below, checked on the funder's own site;
 *   2. the Grant row is marked deadlineType = "rolling" (set after reading the funder's page);
 *   3. the listing itself says applications are accepted all year or on a rolling basis.
 */

export type OpenAllYearScheme = {
  key: string;
  label: string;
  /** Matches the grant's name. */
  name: RegExp;
  /** Matches the funder, when the name alone would be ambiguous. */
  funder?: RegExp;
  /** The funder's own page for the scheme. Used as the outbound link. */
  officialUrl: string;
  /** When the scheme was last confirmed as open all year on that page. */
  verifiedOn: string;
};

export const OPEN_ALL_YEAR_SCHEMES: OpenAllYearScheme[] = [
  {
    key: "start-up-loans",
    label: "Start Up Loans",
    name: /^(?!.*virgin)\s*start[\s-]?up loans?( scheme| programme)?\s*$/i,
    officialUrl: "https://www.startuploans.co.uk/",
    verifiedOn: "2026-11-30",
  },
  {
    key: "general-export-facility",
    label: "General Export Facility",
    name: /\bgeneral export facility\b/i,
    officialUrl: "https://www.gov.uk/guidance/general-export-facility",
    verifiedOn: "2026-11-30",
  },
];

const OPEN_ALL_YEAR_WORDING =
  /(rolling (?:basis|deadline|programme|application)|open all year|apply (?:at )?any ?time|no (?:fixed |set )?(?:closing date|deadline)|applications? (?:are )?(?:accepted|considered|reviewed|welcome) (?:all year|throughout the year|year[- ]round|at any time)|always open|continuously open|ongoing basis|open year[- ]round)/i;

export type OpenAllYearInput = {
  name?: string | null;
  funder?: string | null;
  deadline?: string | Date | null;
  deadlineType?: string | null;
  description?: string | null;
  eligibility?: string | null;
  objectives?: string | null;
};

export function openAllYearScheme(grant: Pick<OpenAllYearInput, "name" | "funder">): OpenAllYearScheme | null {
  const name = String(grant.name ?? "");
  if (!name.trim()) return null;
  return (
    OPEN_ALL_YEAR_SCHEMES.find(
      (scheme) => scheme.name.test(name) && (!scheme.funder || scheme.funder.test(String(grant.funder ?? ""))),
    ) ?? null
  );
}

/** True when a grant with no closing date has evidence that it is open all year. */
export function isOpenAllYear(grant: OpenAllYearInput): boolean {
  if (grant.deadline) return false;
  if (String(grant.deadlineType ?? "").toLowerCase() === "rolling") return true;
  if (openAllYearScheme(grant)) return true;
  return OPEN_ALL_YEAR_WORDING.test(
    [grant.description, grant.eligibility, grant.objectives].filter(Boolean).join(" "),
  );
}
