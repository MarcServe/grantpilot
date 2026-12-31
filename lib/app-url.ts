/**
 * The site's base address for links in emails and messages, from NEXT_PUBLIC_APP_URL.
 * Tidied, because a stray line break or trailing slash in the setting breaks every link built
 * from it (seen in production: "https://www.grantscopilot.com\n/data-vault").
 */
export function appBaseUrl(fallback = "https://www.grantscopilot.com"): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return raw || fallback.trim().replace(/\/+$/, "");
}
