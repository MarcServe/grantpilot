import { isGrantAggregatorUrl } from "@/lib/grant-application-url-quality";

/**
 * Pages that can never be a funder's own list of grants: search results, social posts, videos,
 * forums and other grant directories. They are refused when a source is imported and skipped
 * when a crawl is due, so a discovery tool cannot fill the registry with them.
 */
const NOT_A_FUNDER_HOST = [
  /^scholar\.google\.[a-z.]+$/,
  /(^|\.)bing\.com$/,
  /(^|\.)duckduckgo\.com$/,
  /(^|\.)yahoo\.com$/,
  /(^|\.)facebook\.com$/,
  /(^|\.)instagram\.com$/,
  /(^|\.)linkedin\.com$/,
  /(^|\.)twitter\.com$/,
  /(^|\.)x\.com$/,
  /(^|\.)tiktok\.com$/,
  /(^|\.)youtube\.com$/,
  /(^|\.)youtu\.be$/,
  /(^|\.)reddit\.com$/,
  /(^|\.)quora\.com$/,
  /(^|\.)medium\.com$/,
  /(^|\.)wikipedia\.org$/,
  /(^|\.)pinterest\.[a-z.]+$/,
  /(^|\.)fundsforngos\.org$/,
  /(^|\.)grantup\.co\.uk$/,
  /(^|\.)govowed\.uk$/,
];

/** Why a page cannot be a grant source, or null when it can. */
export function grantSourceRejection(endpoint: string): string | null {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return "Invalid source URL.";
  }
  const host = url.hostname.toLowerCase();
  // Google search results, redirects and ad links. Google.org and Google Cloud are real funders.
  const googleLink = /^(www\.)?google\.[a-z.]+$/.test(host) && /^\/(search|goto|aclk|url|imgres)\b/.test(url.pathname);
  if (googleLink || NOT_A_FUNDER_HOST.some((pattern) => pattern.test(host))) {
    return "Search results, social media, video and forum pages are not grant sources.";
  }
  if (isGrantAggregatorUrl(endpoint)) return "Another grant directory is not a funder's own source.";
  return null;
}
