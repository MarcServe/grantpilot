import { isGrantAggregatorUrl } from "@/lib/grant-application-url-quality";
import { pageNamesFunder } from "@/lib/funder-domains";
import { grantWebPage, isDirectFunderUrl, safeExternalGrantUrl } from "@/lib/grant-source-links";

/**
 * Finds the funder's own page for a grant that is only known through a third-party listing.
 * A link is accepted only when it is on the funder's own website AND the page is about this
 * grant. A third-party page is never returned, whatever it says.
 *
 * Steps, stopping at the first that succeeds:
 *   1. a link we already hold that is on the funder's site;
 *   2. a link on the third-party listing that leads to the funder's site;
 *   3. a web search for the funder's page, then the same checks on the result.
 */

export type FunderLinkMethod = "already_held" | "linked_from_listing" | "web_search";

export type FunderLink = {
  url: string;
  host: string;
  method: FunderLinkMethod;
  /** Why the page was accepted as the funder's own, in words a person can check. */
  evidence: string;
};

export type FunderLinkGrant = {
  name: string;
  funder?: string | null;
  applicationUrl?: string | null;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
};

export type FunderLinkDeps = {
  /** Returns the page's HTML, or null when it cannot be loaded. */
  fetchHtml: (url: string) => Promise<string | null>;
  /** Returns candidate URLs for the funder's page. Optional: step 3 is skipped without it. */
  search?: (grant: FunderLinkGrant) => Promise<string[]>;
};

const NAME_STOP_WORDS = new Set([
  "the", "and", "for", "grant", "grants", "fund", "funds", "funding", "programme", "program", "scheme", "support",
  "business", "businesses", "small", "round", "phase", "call", "competition", "award", "awards", "new", "open",
]);

/** Words that identify this grant, as opposed to grants in general. */
export function distinctiveNameWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 3 && !NAME_STOP_WORDS.has(word) && !/^20\d{2}$/.test(word));
}

/**
 * The page is about this grant when it carries nearly all of the grant's distinctive words as
 * whole words, including the two longest. A page for a different competition on the same
 * funder site shares a few common words, so a loose match is not enough.
 */
export function pageIsAboutGrant(text: string, name: string): boolean {
  const words = [...new Set(distinctiveNameWords(name))];
  if (words.length === 0) return false;
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const has = (word: string) => lower.includes(` ${word} `);
  const longest = [...words].sort((a, b) => b.length - a.length).slice(0, 2);
  if (!longest.every(has)) return false;
  const found = words.filter(has).length;
  return found >= Math.ceil(words.length * 0.8);
}

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

function plainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

/** Outbound links on a page, as absolute URLs on other hosts, with their link text. */
export function outboundLinks(html: string, pageUrl: string): Array<{ url: string; text: string }> {
  const origin = hostOf(pageUrl);
  const links: Array<{ url: string; text: string }> = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    let absolute: string | null = null;
    try {
      absolute = grantWebPage(new URL(match[1], pageUrl).href);
    } catch {
      absolute = null;
    }
    if (!absolute || seen.has(absolute)) continue;
    if (hostOf(absolute) === origin || isGrantAggregatorUrl(absolute)) continue;
    seen.add(absolute);
    links.push({ url: absolute, text: plainText(match[2]).trim() });
  }
  return links;
}

/**
 * Accept a candidate only if it is on the funder's own site and about this grant.
 * "Funder's own site" means the address belongs to the funder, or the page itself names the
 * funder as the site's owner.
 */
/** Pages on a funder's site that are never the grant's own page. */
const NOT_A_GRANT_PAGE = /\/news\/|\/events?\/|\/search\b|\/press(-releases?)?\/|\/blog\/|mgIssueHistory|^https?:\/\/democracy\./i;

/** The page's own headline: its title and main headings, plus the words in its address. */
function headline(html: string, url: string): string {
  const parts = [
    html.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i)?.[1] ?? "",
    ...[...html.matchAll(/<h1[^>]*>([\s\S]{0,300}?)<\/h1>/gi)].map((match) => match[1]),
    decodeURIComponent(new URL(url).pathname).replace(/[-_/]+/g, " "),
  ];
  return ` ${plainText(parts.join(" ")).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
}

/**
 * The page's headline must name this grant. A funder's site carries many schemes, and a page
 * for a different one can mention this grant in its body. Words from the funder's own name are
 * ignored, so "D-Prize" by D-Prize is satisfied by the funder's page.
 */
export function headlineNamesGrant(html: string, url: string, grant: FunderLinkGrant): boolean {
  const funderWords = new Set(String(grant.funder ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" "));
  const words = [...new Set(distinctiveNameWords(grant.name))].filter((word) => !funderWords.has(word));
  if (words.length === 0) return true;
  const text = headline(html, url);
  const found = words.filter((word) => text.includes(` ${word} `) || text.includes(` ${word}s `)).length;
  return found >= Math.ceil(words.length / 2);
}

async function acceptCandidate(
  url: string,
  grant: FunderLinkGrant,
  deps: FunderLinkDeps,
): Promise<{ evidence: string } | null> {
  const page = safeExternalGrantUrl(url);
  if (!page || NOT_A_GRANT_PAGE.test(page)) return null;
  const addressIsFunder = isDirectFunderUrl(page, grant.funder);
  const html = await deps.fetchHtml(page);
  if (!html) return null;
  const ownerStatement = addressIsFunder ? null : pageNamesFunder(html, grant.funder);
  if (!addressIsFunder && !ownerStatement) return null;
  if (!pageIsAboutGrant(plainText(html), grant.name)) return null;
  if (!headlineNamesGrant(html, page, grant)) return null;
  // A withdrawn or archived page means the scheme has ended.
  if (/<title[^>]*>[^<]{0,40}\b(withdrawn|archived)\b/i.test(html)) return null;
  return {
    evidence: addressIsFunder
      ? `Address ${hostOf(page)} belongs to ${grant.funder ?? "the funder"}; page names the grant.`
      : `Site states its owner as "${ownerStatement}"; page names the grant.`,
  };
}

export async function findFunderLink(grant: FunderLinkGrant, deps: FunderLinkDeps): Promise<FunderLink | null> {
  const held = [grant.directApplicationUrl, grant.detailUrl, grant.applicationUrl]
    .map((url) => grantWebPage(url))
    .filter((url): url is string => !!url);

  // 1. A link we already hold on the funder's own site.
  for (const url of held) {
    if (!isDirectFunderUrl(url, grant.funder)) continue;
    return { url, host: hostOf(url), method: "already_held", evidence: `Address ${hostOf(url)} belongs to ${grant.funder ?? "the funder"}.` };
  }

  // 2. Follow the third-party listing to the funder's site.
  for (const listing of held.slice(0, 2)) {
    const html = await deps.fetchHtml(listing);
    if (!html) continue;
    const nameWords = distinctiveNameWords(grant.name);
    const candidates = outboundLinks(html, listing)
      .map((link) => ({
        ...link,
        // Prefer links whose text or address mentions the grant, then links on the funder's address.
        rank:
          (nameWords.some((word) => `${link.text} ${link.url}`.toLowerCase().includes(word)) ? 2 : 0) +
          (isDirectFunderUrl(link.url, grant.funder) ? 1 : 0),
      }))
      .filter((link) => link.rank > 0)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 6);
    for (const candidate of candidates) {
      const accepted = await acceptCandidate(candidate.url, grant, deps);
      if (accepted) return { url: candidate.url, host: hostOf(candidate.url), method: "linked_from_listing", evidence: accepted.evidence };
    }
  }

  // 3. Search the web for the funder's page.
  if (deps.search) {
    const results = (await deps.search(grant).catch(() => [])).slice(0, 5);
    for (const url of results) {
      const accepted = await acceptCandidate(url, grant, deps);
      if (accepted) return { url: safeExternalGrantUrl(url)!, host: hostOf(url), method: "web_search", evidence: accepted.evidence };
    }
  }

  return null;
}
