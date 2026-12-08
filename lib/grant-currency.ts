import { funderOutsideUk } from "@/lib/constants";

export type GrantCurrencyInput = {
  currency?: string | null;
  fundingValue?: { currency?: string | null; evidence?: string | null } | null;
  fundingValueEvidence?: string | null;
  description?: string | null; eligibility?: string | null; objectives?: string | null;
  /** The grant's own facts about where the funder is, never the applicant's. */
  funderLocations?: string[] | null;
  regions?: string[] | null;
  funderSiteHost?: string | null;
  applicationUrl?: string | null;
};
const UK_PLACE = /^(uk|uk-wide|united kingdom|great britain|england|scotland|wales|northern ireland)$/i;
const EU_PLACE = /^(eu|eu-wide|european union|europe)$/i;
function allMatch(places: string[] | null | undefined, pattern: RegExp): boolean {
  const list = (places ?? []).map((place) => String(place).trim()).filter(Boolean);
  return list.length > 0 && list.every((place) => pattern.test(place));
}
function host(value?: string | null): string {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return "";
  try {
    return new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return "";
  }
}
/**
 * A funder on a .uk address, or one that only serves the UK, pays in pounds; an EU institution
 * or an EU-only funder, in euros. Anything wider is left without a currency.
 */
function funderCurrency(grant: GrantCurrencyInput): string | null {
  const hosts = [host(grant.funderSiteHost), host(grant.applicationUrl)].filter(Boolean);
  const ukHost = hosts.some((name) => name.endsWith(".uk"));
  const euHost = hosts.some((name) => name.endsWith(".europa.eu"));
  // Regions were once filled with "England" for every grant that had none, US ones included, so
  // they only count when the funder's own location does not say it is elsewhere.
  const regionsUk = allMatch(grant.regions, UK_PLACE) && !funderOutsideUk(grant.funderLocations);
  const uk = ukHost || regionsUk || allMatch(grant.funderLocations, UK_PLACE);
  const eu = euHost || allMatch(grant.regions, EU_PLACE) || allMatch(grant.funderLocations, EU_PLACE);
  if (uk && !eu) return "GBP";
  if (eu && !uk) return "EUR";
  return null;
}
const supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));
function validCode(value: unknown): string | null {
  const code = String(value ?? "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) && supportedCurrencies.has(code) ? code : null;
}
function mentionedCurrencies(text: string): string[] {
  const codes: string[] = [];
  const exact = validCode(text);
  if (exact) codes.push(exact);
  for (const match of text.matchAll(/\bcurrency\s*[:=]\s*([A-Z]{3})\b/gi)) {
    const code = validCode(match[1]);
    if (code) codes.push(code);
  }
  for (const match of text.matchAll(/\b([A-Z]{3})\s*(?=\d)|\d[\d,.]*\s*([A-Z]{3})\b/g)) {
    const code = match[1] ?? match[2];
    if (supportedCurrencies.has(code)) codes.push(code);
  }
  if (/£/.test(text)) codes.push("GBP");
  if (/€/.test(text)) codes.push("EUR");
  if (/\bUS\$/.test(text)) codes.push("USD");
  if (/\b(?:AU|A)\$/.test(text)) codes.push("AUD");
  if (/\b(?:CA|C)\$/.test(text)) codes.push("CAD");
  if (/\bNZ\$/.test(text)) codes.push("NZD");
  return [...new Set(codes)];
}
/**
 * Never infer currency from the business's region or a bare dollar sign. The funder's own
 * location is used last, and only when it is a single currency area.
 */
export function resolveGrantCurrency(grant: GrantCurrencyInput): string | null {
  const declared = validCode(grant.currency) ?? validCode(grant.fundingValue?.currency);
  if (declared) return declared;
  const evidence = mentionedCurrencies(grant.fundingValueEvidence ?? grant.fundingValue?.evidence ?? "");
  if (evidence.length) return evidence.length === 1 ? evidence[0] : null;
  const context = mentionedCurrencies([grant.description, grant.eligibility, grant.objectives].filter(Boolean).join(" ").slice(0, 20000));
  if (context.length === 1) return context[0];
  return context.length === 0 ? funderCurrency(grant) : null;
}
export function formatCurrencyAmount(amount: number, currency: string | null): string {
  return currency ? new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: 0 }).format(amount)
    : amount.toLocaleString("en-GB");
}
