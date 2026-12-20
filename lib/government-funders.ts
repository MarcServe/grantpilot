/**
 * Funders that are part of, or set up and backed by, UK government (central, devolved or local).
 * Used to count "government-backed" options on the public pages, so the list errs on the side of
 * leaving a funder out: a name only counts when it clearly matches one of these.
 */
const GOVERNMENT_FUNDER_PATTERNS: RegExp[] = [
  /\binnovate uk\b/i,
  /\bukri\b|\buk research and innovation\b/i,
  /\bbritish business bank\b/i,
  /\bstart up loans?\b/i,
  /\bbritish international investment\b/i,
  /\buk export finance\b/i,
  /\bdepartment (for|of)\b/i,
  /\bhm (government|treasury|revenue)\b/i,
  /\bgov\.uk\b/i,
  /\b(scottish|welsh) government\b/i,
  /\bnorthern ireland executive\b|\binvest northern ireland\b|\binvest ni\b/i,
  /\bscottish enterprise\b|\bhighlands and islands enterprise\b|\bsouth of scotland enterprise\b/i,
  /\bbusiness wales\b|\bdevelopment bank of wales\b/i,
  /\b(city|county|borough|district|metropolitan|town) council\b|\bcouncil of\b|\bcombined authority\b|\bgreater london authority\b|\bmayor of london\b/i,
  /\bgrowth hub\b/i,
  /\bnational lottery\b/i,
  /\barts council\b|\bsport england\b|\bhistoric england\b/i,
  /\bcatapult\b/i,
];

export function isGovernmentFunder(funder: string | null | undefined): boolean {
  const name = String(funder ?? "").trim();
  if (!name) return false;
  return GOVERNMENT_FUNDER_PATTERNS.some((pattern) => pattern.test(name));
}
