/**
 * Past public grants from UKRI's Gateway to Research (GtR): every UKRI and Innovate UK award a
 * company has taken part in, with its own share where the record gives one. Free and open, no key.
 *
 * A company can appear under more than one organisation record ("G S A (ENVIRONMENTAL) LIMITED"
 * and "GSA Environmental Ltd"), so records are matched on the name with spacing, punctuation and
 * legal suffixes removed, and each award is counted once.
 */

const GTR = "https://gtr.ukri.org";
const USER_AGENT = "Mozilla/5.0 (compatible; GrantsCopilot business check)";

export type PastAward = {
  id: string;
  title: string;
  funder: string;
  category: string;
  reference: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
  /** The whole award or project value. */
  awardValue: number | null;
  /** This company's own grant and costs, when the award record lists them. */
  companyGrant: number | null;
  companyCosts: number | null;
  /** True when the company led the project. */
  lead: boolean;
  leadOrgName: string;
  url: string;
};

export type GrantsHistory = {
  matchedOrganisations: Array<{ id: string; name: string; postcode: string | null; url: string }>;
  awards: PastAward[];
  searchUrl: string;
};

/** "G S A (ENVIRONMENTAL) LIMITED" and "GSA Environmental Ltd" both become "gsa environmental". */
export function normaliseOrgName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[().,'’"-]/g, " ")
    .replace(/\b(limited|ltd|plc|llp|lp|cic|the|uk)\b/g, " ")
    .replace(/\b([a-z])\s+(?=[a-z]\b)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** A minimal CSV parser for GtR's export: quoted fields, commas and doubled quotes. */
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((cell) => cell.trim()));
  if (!header) return [];
  return body.map((cells) => Object.fromEntries(header.map((name, index) => [name.trim(), (cells[index] ?? "").trim()])));
}

const day = (value: string | undefined | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null);
const money = (value: string | number | undefined | null) => {
  const number = typeof value === "number" ? value : Number(String(value ?? "").replace(/[£,\s]/g, ""));
  return Number.isFinite(number) && number > 0 ? number : null;
};

/** Awards from one organisation's CSV export. Pure, so it can be tested. */
export function awardsFromCsv(csv: string): PastAward[] {
  return parseCsv(csv)
    .filter((row) => row.ProjectId)
    .map((row) => ({
      id: row.ProjectId,
      title: row.Title,
      funder: row.FundingOrgName,
      category: row.ProjectCategory,
      reference: row.ProjectReference,
      startDate: day(row.StartDate),
      endDate: day(row.EndDate),
      status: row.Status,
      awardValue: money(row.AwardPounds),
      companyGrant: null,
      companyCosts: null,
      lead: false,
      leadOrgName: row.LeadOrgName,
      url: `${GTR}${row.GTRProjectUrl || `/find-research-and-innovation/project/${row.ProjectId}`}`,
    }));
}

type AwardDetail = {
  participantValues?: Array<{ organisationName?: string; role?: string; grantOffer?: number | null; projectCost?: number | null }>;
};

/** This company's share of an award, from the award's participant list. Pure, so it can be tested. */
export function companyShare(detail: AwardDetail, companyName: string): { grant: number | null; costs: number | null; lead: boolean } {
  const target = normaliseOrgName(companyName);
  const mine = (detail.participantValues ?? []).filter((p) => normaliseOrgName(String(p.organisationName ?? "")) === target);
  const withMoney = mine.find((p) => money(p.grantOffer) != null || money(p.projectCost) != null);
  return {
    grant: money(withMoney?.grantOffer),
    costs: money(withMoney?.projectCost),
    lead: mine.some((p) => /LEAD/i.test(String(p.role ?? ""))),
  };
}

async function getText(url: string, accept: string, timeoutMs = 12_000): Promise<string | null> {
  try {
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

async function getJson<T>(url: string): Promise<T | null> {
  const text = await getText(url, "application/json");
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const MAX_ORGANISATIONS = 3;
const MAX_AWARD_DETAILS = 12;

/** Looks the company up on Gateway to Research. Null when the service could not be reached. */
export async function fetchGrantsHistory(companyName: string): Promise<GrantsHistory | null> {
  const searchUrl = `${GTR}/find-research-and-innovation/search?term=${encodeURIComponent(companyName)}`;
  const target = normaliseOrgName(companyName);
  // The registered name and its plain form ("gsa environmental") find different spellings.
  const queries = [...new Set([companyName, target])];
  const searches = await Promise.all(
    queries.map((query) => getJson<{ organisationList?: Array<{ id?: string; name?: string }> }>(`${GTR}/api/v3/organisations?query=${encodeURIComponent(query)}`)),
  );
  if (searches.every((search) => !search)) return null;
  const seen = new Set<string>();
  const matched = searches
    .flatMap((search) => search?.organisationList ?? [])
    .filter((org) => org.id && org.name && normaliseOrgName(org.name) === target && !seen.has(org.id) && Boolean(seen.add(org.id)))
    .slice(0, MAX_ORGANISATIONS);

  const organisations = await Promise.all(
    matched.map(async (org) => {
      const detail = await getJson<{ postcode?: string }>(`${GTR}/api/v3/organisations/${org.id}`);
      return { id: org.id!, name: org.name!, postcode: detail?.postcode ?? null, url: `${GTR}/find-research-and-innovation/organisation/${org.id}` };
    }),
  );

  const byId = new Map<string, PastAward>();
  for (const org of organisations) {
    const csv = await getText(`${GTR}/awards-csv?organisation=${org.id}`, "text/csv", 20_000);
    for (const award of csv ? awardsFromCsv(csv) : []) if (!byId.has(award.id)) byId.set(award.id, award);
  }
  const awards = [...byId.values()].sort((a, b) => String(b.startDate ?? "").localeCompare(String(a.startDate ?? "")));

  // The company's own share, newest awards first, a few at a time to be polite to the service.
  const withDetail = awards.slice(0, MAX_AWARD_DETAILS);
  for (let i = 0; i < withDetail.length; i += 3) {
    await Promise.all(
      withDetail.slice(i, i + 3).map(async (award) => {
        const detail = await getJson<AwardDetail>(`${GTR}/api/v3/awards/${award.id}`);
        if (!detail) return;
        const share = companyShare(detail, companyName);
        award.companyGrant = share.grant;
        award.companyCosts = share.costs;
        award.lead = share.lead || normaliseOrgName(award.leadOrgName) === target;
      }),
    );
  }
  return { matchedOrganisations: organisations, awards, searchUrl };
}
