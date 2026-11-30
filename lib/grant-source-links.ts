import { isGrantAggregatorUrl, isVerifiedApplicationQuality } from "@/lib/grant-application-url-quality";
import { openAllYearScheme } from "@/lib/open-all-year-schemes";
import { funderDomainMatches } from "@/lib/funder-domains";

// Exact-record correction, verified against the funder's published competition.
// Do not match by a loose title: later phases and similarly named calls differ.
const SOURCE_CORRECTIONS: Record<string, string> = {
  c10e491028ac6ce7ca05b7331cd2ca943: "https://apply-for-innovation-funding.service.gov.uk/competition/2584/overview/4c7afb5d-4572-4ef2-9507-73ef2dec8ec8",
};
export function correctedGrantSourceUrl(id?: string | null): string | null {
  return id ? SOURCE_CORRECTIONS[id] ?? null : null;
}
export function grantWebPage(raw?: string | null): string | null {
  try {
    const url = new URL(raw?.trim() ?? "");
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || /(^|\.)grantscopilot\.com$/i.test(url.hostname) || /\.(png|jpe?g|gif|webp|svg|pdf)(?:$)/i.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}
/**
 * The only way a stored grant URL may be opened for a user. Returns the URL when it is a
 * web page that is not a third-party grant finder, broker, blog or social post; otherwise null.
 * Users must never be redirected to another grants site.
 */
export function safeExternalGrantUrl(raw?: string | null): string | null {
  const page = grantWebPage(raw);
  return page && !isGrantAggregatorUrl(page) ? page : null;
}
export function isRecognisedFunderUrl(raw?: string | null): boolean {
  const page = grantWebPage(raw); if (!page) return false;
  return /(^|\.)(gov\.uk|gov\.scot|gov\.wales|nhs\.uk|ukri\.org|europa\.eu|grants\.gov|nsf\.gov|nih\.gov)$/i.test(new URL(page).hostname);
}

const GENERIC_FUNDER_WORDS = new Set([
  "the", "and", "for", "fund", "funds", "funding", "grant", "grants", "trust", "foundation", "council", "city",
  "county", "borough", "business", "growth", "national", "united", "kingdom", "british", "bank", "group",
  "company", "limited", "programme", "program", "capital", "government", "department", "agency", "enterprise",
  "innovation", "innovate", "development", "partnership", "network", "hub", "centre", "center", "support",
  "service", "services", "international", "global", "community", "charitable", "charity", "awards", "award",
]);

/**
 * True when the page sits on the funder's own website: a recognised public-sector domain, or a
 * host that carries the funder's name ("labs.uk.barclays" for Barclays Eagle Labs,
 * "british-business-bank.co.uk" for British Business Bank). Grant finders, brokers, blogs
 * and social posts never qualify.
 */
export function isDirectFunderUrl(raw?: string | null, funder?: string | null): boolean {
  const page = safeExternalGrantUrl(raw);
  if (!page) return false;
  if (isRecognisedFunderUrl(page)) return true;
  const host = new URL(page).hostname.toLowerCase().replace(/^www\./, "");
  const compactHost = host.replace(/[^a-z0-9]/g, "");
  const words = String(funder ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
  if (words.length === 0) return false;
  if (funderDomainMatches(host, funder)) return true;
  const compactName = words.join("");
  if (compactName.length >= 6 && compactHost.includes(compactName)) return true;
  return words.some((word) => word.length >= 4 && !GENERIC_FUNDER_WORDS.has(word) && compactHost.includes(word));
}
function hostConfirmed(url: string, confirmedHost?: string | null): boolean {
  const confirmed = String(confirmedHost ?? "").toLowerCase().replace(/^www\./, "");
  if (!confirmed || isGrantAggregatorUrl(url)) return false;
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  return host === confirmed || host.endsWith(`.${confirmed}`);
}
export function resolveGrantSourceLinks(grant: {
  id?: string | null; grantId?: string | null; detailUrl?: string | null;
  applicationUrl?: string | null; directApplicationUrl?: string | null; applicationUrlQuality?: string | null;
  funder?: string | null; name?: string | null; grantName?: string | null; deadline?: string | Date | null;
  /** Host confirmed as the funder's own site by reading the page (see scripts/verify-funder-links.ts). */
  funderSiteHost?: string | null;
}) {
  // A verified open-all-year scheme always links to its official page, whatever the record holds.
  const scheme = grant.deadline ? null : openAllYearScheme({ name: grant.name ?? grant.grantName, funder: grant.funder });
  const corrected = correctedGrantSourceUrl(grant.id ?? grant.grantId) ?? scheme?.officialUrl ?? null;
  const detail = grantWebPage(grant.detailUrl); const legacy = grantWebPage(grant.applicationUrl);
  const direct = grantWebPage(grant.directApplicationUrl);
  const candidates = [...new Set([detail, legacy, direct].filter((url): url is string => !!url))];
  const applicationUrl = isVerifiedApplicationQuality(grant.applicationUrlQuality)
    ? [direct, legacy].find((url): url is string => !!url && !isGrantAggregatorUrl(url)) ?? null : null;
  const sourceUrl = corrected ?? candidates.find(isRecognisedFunderUrl)
    ?? candidates.find(url => !isGrantAggregatorUrl(url)) ?? null;
  const discoveryUrl = candidates.find(isGrantAggregatorUrl) ?? null;
  // The only link a user may be sent to: a verified application start on a non-third-party
  // host, or a page on the funder's own website. Anything else stays internal.
  const directUrl = applicationUrl
    ?? (sourceUrl === corrected ? sourceUrl : null)
    ?? candidates.find((url) => isDirectFunderUrl(url, grant.funder))
    ?? candidates.find((url) => hostConfirmed(url, grant.funderSiteHost)) ?? null;
  return { sourceUrl, applicationUrl, discoveryUrl, directUrl,
    isOfficial: !!sourceUrl && (sourceUrl === corrected || isRecognisedFunderUrl(sourceUrl)),
    discoveryOnly: !sourceUrl && !!discoveryUrl,
    label: sourceUrl ? (sourceUrl === corrected || isRecognisedFunderUrl(sourceUrl) ? "View official grant page" : "View grant information") : "View discovery listing",
  };
}
