/**
 * Grants.gov pages are drawn by scripts, so they cannot be read like other funder pages. The same
 * facts come from the public record service. This turns one record into plain labelled text, so
 * the fit reader can quote it and the quote checks work exactly as they do for a web page.
 */

const RECORD_SERVICE = "https://api.grants.gov/v1/api/fetchOpportunity";

type Named = { description?: unknown };
type RecordPart = Record<string, unknown>;

function plain(value: unknown): string {
  return String(value ?? "")
    .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s*\.\s*(\.\s*)+/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

function names(value: unknown): string {
  return Array.isArray(value) ? value.map((entry) => plain((entry as Named)?.description)).filter(Boolean).join("; ") : "";
}

function money(value: unknown): string {
  const text = String(value ?? "").trim();
  return /^\d+(\.\d+)?$/.test(text) && Number(text) > 0 ? `$${Number(text).toLocaleString("en-US")}` : "";
}

function day(value: unknown): string {
  return String(value ?? "").replace(/\s+\d{1,2}:\d{2}:\d{2}\s*[AP]M\s*\w*$/i, "").trim();
}

function yesNo(value: unknown): string {
  const text = String(value ?? "").toLowerCase();
  return text === "true" || text === "y" ? "Yes" : text === "false" || text === "n" ? "No" : "";
}

/** The record as labelled lines of text. Empty when the record has no title. */
export function grantsGovRecordText(record: unknown): string {
  const data = (record ?? {}) as RecordPart;
  const title = plain(data.opportunityTitle);
  if (!title) return "";
  // A posted opportunity keeps its facts in the synopsis; a forecast keeps them in the forecast.
  const forecast = !data.synopsis && Boolean(data.forecast);
  const part = ((data.synopsis ?? data.forecast) ?? {}) as RecordPart;
  const lines: Array<[string, string]> = [
    ["Opportunity title", title],
    ["Opportunity number", plain(data.opportunityNumber)],
    ["Status", forecast ? "Forecasted" : plain(data.ost)],
    ["Agency", plain(part.agencyName ?? (data.agencyDetails as RecordPart | undefined)?.agencyName)],
    ["Description", plain(part.synopsisDesc ?? part.forecastDesc)],
    ["Eligible applicants", names(part.applicantTypes)],
    ["Additional information on eligibility", plain(part.applicantEligibilityDesc)],
    ["Funding instrument type", names(part.fundingInstruments)],
    ["Category of funding activity", names(part.fundingActivityCategories)],
    ["Cost sharing or matching requirement", yesNo(part.costSharing)],
    ["Award ceiling", money(part.awardCeiling)],
    ["Award floor", money(part.awardFloor)],
    ["Estimated total program funding", money(part.estimatedFunding)],
    ["Expected number of awards", /^\d+$/.test(String(part.numberOfAwards ?? "")) ? String(part.numberOfAwards) : ""],
    ["Posted date", day(part.postingDate)],
    [forecast ? "Estimated application due date" : "Closing date for applications", day(forecast ? part.estApplicationResponseDate : part.responseDate)],
    ["Closing date explanation", plain(part.responseDateDesc ?? part.estApplicationResponseDateDesc)],
    ["Estimated award date", day(part.estAwardDate)],
    ["Estimated project start date", day(part.estProjectStartDate)],
    ["Fiscal year", plain(part.fiscalYear)],
    ["Link to additional information", plain(part.fundingDescLinkUrl)],
  ];
  return lines
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${/[.!?]$/.test(value) ? value : `${value}.`}`)
    .join("\n");
}

/** Fetch one opportunity's record. Null when the service is unreachable or holds no record. */
export async function fetchGrantsGovRecord(opportunityId: number): Promise<RecordPart | null> {
  try {
    const response = await fetch(RECORD_SERVICE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ opportunityId }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: RecordPart };
    return body.data?.opportunityTitle ? body.data : null;
  } catch {
    return null;
  }
}
