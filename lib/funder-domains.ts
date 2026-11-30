/**
 * Ways to recognise a funder's own website when its address does not spell out the funder's
 * name. Used by isDirectFunderUrl, which decides whether a link may be opened for a user.
 *
 *   1. Known funders: a list of funders and the domains they publish on.
 *   2. Initials: "Arts and Humanities Research Council" on ahrc.ukri.org, "UKSPF" style hosts.
 *   3. Page evidence: scripts/verify-funder-links.ts opens the page and checks that the site
 *      names the funder as its owner, then records the host on the grant (funderSiteHost).
 */

/** Funder name pattern → domains that funder owns. Sub-domains are included. */
const KNOWN_FUNDER_DOMAINS: Array<{ funder: RegExp; domains: string[] }> = [
  { funder: /innovate uk|ukri|uk research and innovation|research council|\b(epsrc|bbsrc|esrc|ahrc|mrc|nerc|stfc)\b/i, domains: ["ukri.org", "iuk-business-connect.org.uk", "innovateukedge.ukri.org"] },
  { funder: /european (commission|innovation council|union)|horizon europe|\beic\b|\beu\b/i, domains: ["europa.eu"] },
  { funder: /british business bank|start up loans/i, domains: ["british-business-bank.co.uk", "startuploans.co.uk"] },
  { funder: /national lottery community fund/i, domains: ["tnlcommunityfund.org.uk"] },
  { funder: /national lottery heritage fund|heritage fund/i, domains: ["heritagefund.org.uk"] },
  { funder: /arts council england/i, domains: ["artscouncil.org.uk"] },
  { funder: /sport england/i, domains: ["sportengland.org"] },
  { funder: /king'?s trust|prince'?s trust/i, domains: ["kingstrust.org.uk", "princes-trust.org.uk"] },
  { funder: /uk export finance|\bukef\b/i, domains: ["ukexportfinance.gov.uk"] },
  { funder: /greater manchester|gm business growth hub|growth company/i, domains: ["businessgrowthhub.com", "growthco.uk"] },
  { funder: /scottish enterprise/i, domains: ["scottish-enterprise.com"] },
  { funder: /business gateway/i, domains: ["bgateway.com"] },
  { funder: /invest northern ireland|invest ni/i, domains: ["investni.com"] },
  { funder: /business wales|welsh government/i, domains: ["businesswales.gov.wales", "gov.wales"] },
  { funder: /development bank of wales/i, domains: ["developmentbank.wales"] },
  { funder: /maurice (and|&) hilda laing|laing family/i, domains: ["laingfamilytrusts.org.uk"] },
  { funder: /promoat/i, domains: ["promoatcapital.com"] },
  { funder: /\bnesta\b/i, domains: ["nesta.org.uk"] },
  { funder: /wellcome/i, domains: ["wellcome.org"] },
  { funder: /esmee fairbairn|esmée fairbairn/i, domains: ["esmeefairbairn.org.uk"] },
  { funder: /paul hamlyn/i, domains: ["phf.org.uk"] },
  { funder: /unltd/i, domains: ["unltd.org.uk"] },
  { funder: /co-?op foundation/i, domains: ["coopfoundation.org.uk"] },
  { funder: /ofwat/i, domains: ["ofwat.gov.uk", "waterinnovation.challenges.org"] },
  { funder: /ofgem/i, domains: ["ofgem.gov.uk"] },
  { funder: /aria\b|advanced research and invention agency/i, domains: ["aria.org.uk"] },
  { funder: /national institute for health|\bnihr\b/i, domains: ["nihr.ac.uk"] },
  { funder: /sbri healthcare/i, domains: ["sbrihealthcare.co.uk"] },
  { funder: /tech nation/i, domains: ["technation.io"] },
  { funder: /santander/i, domains: ["santander.co.uk", "santanderx.com"] },
  { funder: /natwest/i, domains: ["natwest.com", "natwestgroup.com"] },
  { funder: /lloyds/i, domains: ["lloydsbank.com", "lloydsbankfoundation.org.uk"] },
  { funder: /hsbc/i, domains: ["hsbc.co.uk", "business.hsbc.uk"] },
];

const INITIALS_STOP_WORDS = new Set(["and", "of", "the", "for", "in", "on", "at", "to", "a", "an"]);

function hostMatchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Initials of a funder's name, e.g. "Arts and Humanities Research Council" → "ahrc". */
export function funderInitials(funder?: string | null): string {
  return String(funder ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word && !INITIALS_STOP_WORDS.has(word))
    .map((word) => word[0])
    .join("");
}

/** An acronym the funder is written with in brackets, e.g. "Medical Research Council (MRC)". */
function bracketedAcronyms(funder?: string | null): string[] {
  return [...String(funder ?? "").matchAll(/\(([A-Za-z]{3,8})\)/g)].map((match) => match[1].toLowerCase());
}

/**
 * True when the host belongs to the funder by the known-funder list or by initials.
 * Initials must be three or more letters and must equal a whole label of the host
 * ("ahrc" in ahrc.ukri.org), never a fragment of one.
 */
export function funderDomainMatches(host: string, funder?: string | null): boolean {
  const cleanHost = host.toLowerCase().replace(/^www\./, "");
  const name = String(funder ?? "");
  if (!name.trim()) return false;
  if (KNOWN_FUNDER_DOMAINS.some((entry) => entry.funder.test(name) && entry.domains.some((domain) => hostMatchesDomain(cleanHost, domain)))) {
    return true;
  }
  const labels = cleanHost.split(".");
  const acronyms = [funderInitials(name), ...bracketedAcronyms(name)].filter((value) => value.length >= 3);
  return acronyms.some((acronym) => labels.includes(acronym));
}

/**
 * Does the page itself name the funder as the owner of the site? Checks the places a site
 * states who runs it: the site name, the title, the copyright line and the organisation
 * markup. Used by the link verifier; returns the sentence it relied on, or null.
 */
export function pageNamesFunder(html: string, funder?: string | null): string | null {
  const words = String(funder ?? "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").split(" ").filter((word) => word.length > 2 && !INITIALS_STOP_WORDS.has(word));
  if (words.length === 0) return null;
  const phrase = words.join(" ");
  const pick = (pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean) as string[];
  const ownershipStatements = [
    ...pick(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/gi),
    ...pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/gi),
    ...pick(/<meta[^>]+name=["']application-name["'][^>]+content=["']([^"']+)["']/gi),
    // Only the site-name part of a title counts: "Scheme name | Site name". A title that merely
    // contains the funder's name (a listing of that funder's scheme) is not ownership.
    ...pick(/<title[^>]*>([\s\S]{0,200}?)<\/title>/gi).map((title) => title.split(/\s[|–—·-]\s/).pop() ?? ""),
    ...pick(/((?:©|&copy;|copyright)[^<]{0,120})/gi),
    ...pick(/"@type"\s*:\s*"(?:Organization|GovernmentOrganization|NGO|Corporation)"[^}]{0,200}?"name"\s*:\s*"([^"]+)"/gi),
  ];
  for (const statement of ownershipStatements) {
    const normalised = statement.toLowerCase().replace(/[^a-z0-9]+/g, " ");
    if (normalised.includes(phrase)) return statement.slice(0, 140);
  }
  return null;
}
