/**
 * A UK company's public record at Companies House: whether it is active, when it was
 * incorporated, where it is registered and whether its filings are up to date.
 *
 * With COMPANIES_HOUSE_API_KEY set, the official API is used. Without it, the public company
 * page is read: the same facts, published for anyone to view. Results are cached for a day.
 */

export type CompanyRecord = {
  number: string;
  name: string;
  /** "active", "dissolved", "liquidation", "administration", ... as Companies House states it. */
  status: string;
  statusDetail: string | null;
  type: string | null;
  incorporatedOn: string | null;
  registeredOffice: string | null;
  sic: string[];
  accountsOverdue: boolean;
  confirmationStatementOverdue: boolean;
  /** Plain warnings shown on the record, e.g. "Confirmation statement overdue". */
  warnings: string[];
  url: string;
  source: "api" | "page";
};

const PAGE = "https://find-and-update.company-information.service.gov.uk/company/";

/** A Companies House number in its standard 8-character form, or null when it cannot be one. */
export function normaliseCompanyNumber(raw?: string | null): string | null {
  const value = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!value) return null;
  const match = value.match(/^([A-Z]{2})?(\d{1,8})$/);
  if (!match) return null;
  const [, prefix = "", digits] = match;
  const number = prefix + digits.padStart(8 - prefix.length, "0");
  return number.length === 8 ? number : null;
}

function text(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toIsoDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(`${value} UTC`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** Read the public company page. Returns null when the page is not a company record. */
export function parseCompanyPage(html: string, number: string): CompanyRecord | null {
  const body = text(html);
  const name = body.match(/Company Overview for (.+?) \(\w{8}\)/)?.[1]?.trim();
  const statusText = body.match(/Company status (.+?) Company type/)?.[1]?.trim();
  if (!name || !statusText) return null;
  const [statusWord, ...rest] = statusText.split(/\s+(?=Dissolved on|Proposal|Voluntary|Active -)/);
  const sic = [...body.matchAll(/\b(\d{5}) - ([^.]+?)(?= \d{5} - | Previous company names| Tell us| Is there|$)/g)].map((m) => `${m[1]} ${m[2].trim()}`);
  const warnings: string[] = [];
  if (/Confirmation statement overdue/i.test(body)) warnings.push("Confirmation statement overdue");
  if (/Accounts overdue/i.test(body)) warnings.push("Accounts overdue");
  if (/proposal to strike off|active proposal to strike/i.test(body)) warnings.push("Proposal to strike off");
  return {
    number,
    name,
    status: statusWord.trim().toLowerCase(),
    statusDetail: rest.join(" ").trim() || null,
    type: body.match(/Company type (.+?) (?:Incorporated on|Dissolved on)/)?.[1]?.trim() ?? null,
    incorporatedOn: toIsoDate(body.match(/Incorporated on (\d{1,2} \w+ \d{4})/)?.[1]),
    registeredOffice: body.match(/Registered office address (.+?) Company status/)?.[1]?.trim() ?? null,
    sic,
    accountsOverdue: /Accounts overdue/i.test(body),
    confirmationStatementOverdue: /Confirmation statement overdue/i.test(body),
    warnings,
    url: `${PAGE}${number}`,
    source: "page",
  };
}

type ApiCompany = {
  company_name?: string;
  company_status?: string;
  company_status_detail?: string;
  type?: string;
  date_of_creation?: string;
  registered_office_address?: Record<string, string | undefined>;
  sic_codes?: string[];
  accounts?: { overdue?: boolean };
  confirmation_statement?: { overdue?: boolean };
};

function fromApi(data: ApiCompany, number: string): CompanyRecord | null {
  if (!data.company_name || !data.company_status) return null;
  const office = data.registered_office_address ?? {};
  const warnings: string[] = [];
  if (data.confirmation_statement?.overdue) warnings.push("Confirmation statement overdue");
  if (data.accounts?.overdue) warnings.push("Accounts overdue");
  if (/strike/.test(data.company_status_detail ?? "")) warnings.push("Proposal to strike off");
  return {
    number,
    name: data.company_name,
    status: data.company_status.toLowerCase(),
    statusDetail: data.company_status_detail ?? null,
    type: data.type ?? null,
    incorporatedOn: data.date_of_creation ?? null,
    registeredOffice: [office.address_line_1, office.address_line_2, office.locality, office.region, office.postal_code].filter(Boolean).join(", ") || null,
    sic: data.sic_codes ?? [],
    accountsOverdue: Boolean(data.accounts?.overdue),
    confirmationStatementOverdue: Boolean(data.confirmation_statement?.overdue),
    warnings,
    url: `${PAGE}${number}`,
    source: "api",
  };
}

/** Look a company up. Null when the number is not valid, not found, or the service is unreachable. */
export async function fetchCompanyRecord(raw?: string | null): Promise<CompanyRecord | null> {
  const number = normaliseCompanyNumber(raw);
  if (!number) return null;
  const key = process.env.COMPANIES_HOUSE_API_KEY?.trim();
  try {
    if (key) {
      const response = await fetch(`https://api.company-information.service.gov.uk/company/${number}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` },
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 86_400 },
      });
      if (response.ok) return fromApi((await response.json()) as ApiCompany, number);
      if (response.status === 404) return null;
    }
    const response = await fetch(`${PAGE}${number}`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; GrantsCopilot company check)", Accept: "text/html" },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 86_400 },
    });
    if (!response.ok) return null;
    return parseCompanyPage(await response.text(), number);
  } catch {
    return null;
  }
}

/** Whole months between two dates. */
export function monthsBetween(from: string | Date, to: Date = new Date()): number {
  const start = from instanceof Date ? from : new Date(from);
  return (to.getUTCFullYear() - start.getUTCFullYear()) * 12 + (to.getUTCMonth() - start.getUTCMonth()) - (to.getUTCDate() < start.getUTCDate() ? 1 : 0);
}

/**
 * The shortest trading history a rule asks for, in months ("at least 12 months", "trading for
 * two years", "established for 3+ years"), or null when the rule does not set one.
 */
export function minimumTradingMonths(rule: string): number | null {
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, twelve: 12, eighteen: 18, twenty: 20 };
  const text = rule.toLowerCase();
  if (!/\b(trad(?:ing|ed)|established|incorporated|operating|in business|registered for|been running)\b/.test(text)) return null;
  const match = text.match(/\b(?:at least|minimum(?: of)?|more than|over|for|of)\s+(\d+|one|two|three|four|five|six|twelve|eighteen|twenty)\+?\s*(months?|years?)\b/)
    ?? text.match(/\b(\d+|one|two|three|four|five|six|twelve|eighteen|twenty)\+?\s*(months?|years?)(?:'|’)?\s*(?:of\s+)?(?:trading|trade|operation)/);
  if (!match) return null;
  const value = Number.isFinite(Number(match[1])) ? Number(match[1]) : words[match[1]];
  if (!value) return null;
  return /year/.test(match[2]) ? value * 12 : value;
}
