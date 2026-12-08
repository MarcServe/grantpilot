import { normalizeGrantDeadlineKey, normalizeGrantTextKey } from "@/lib/grant-candidate-quality";
import { grantRecordStrength, isWeakIdentityKey, type GrantDataQualityInput } from "@/lib/grant-data-quality";

/**
 * Telling two records of one funding scheme apart from two schemes that look alike.
 *
 * The same scheme reaches the catalogue many times: from the funder's feed, a web search and
 * a directory, each spelling the funder or the title a little differently ("Innovate UK" /
 * "UK Research and Innovation", "PhotonQBoost Programme" / "PhotonQBoost Project", a deadline
 * one day apart because of a time zone). These helpers recognise that, and pick the one
 * record to show.
 */

export type DuplicateCandidate = Pick<GrantDataQualityInput, "name" | "funder" | "deadline"> & {
  id?: string | null;
  createdAt?: string | null;
};

const NAME_STOPWORDS = new Set(["the", "a", "an", "of", "for", "and", "uk", "scheme", "programme", "program", "to", "in", "on", "with"]);

/** Funders that are one organisation, or one part of another, for this purpose. */
const FUNDER_FAMILIES: Array<{ family: string; pattern: RegExp }> = [
  {
    family: "ukri",
    pattern: /\b(innovate uk|ukri|uk research (?:and|&) innovation|medical research council|mrc|epsrc|engineering and physical sciences research council|bbsrc|biotechnology and biological sciences research council|esrc|economic and social research council|ahrc|arts and humanities research council|nerc|natural environment research council|stfc|science and technology facilities council|research england)\b/,
  },
  { family: "european commission", pattern: /\b(european commission|european union|horizon europe|eic|european innovation council|erc|european research council|eismea)\b/ },
  { family: "uk government", pattern: /\b(department for [a-z ,&]+|dsit|dbt|defra|beis|hm government|uk government|office for [a-z ]+)\b/ },
];

const FUNDER_STOPWORDS = new Set([
  "the", "of", "and", "for", "uk", "city", "council", "ltd", "limited", "plc", "government", "part", "via", "by",
  "foundation", "trust", "fund", "agency", "department", "office", "national", "programme", "project", "group",
  "mobile", "development", "network", "partnership", "initiative",
]);

function singular(word: string): string {
  if (/^(grants|funds|awards|loans|vouchers|competitions|prizes|calls|ups)$/.test(word)) return word.slice(0, -1);
  return word;
}

function words(text?: string | null): string[] {
  return normalizeGrantTextKey(text).split(" ").filter(Boolean);
}

function funderTokens(funder?: string | null): Set<string> {
  return new Set(words(funder).filter((word) => word.length > 1 && !FUNDER_STOPWORDS.has(word)));
}

function funderFamilies(funder?: string | null): Set<string> {
  const text = normalizeGrantTextKey(funder);
  return new Set(FUNDER_FAMILIES.filter(({ pattern }) => pattern.test(text)).map(({ family }) => family));
}

/** True when two funder names could be the same organisation. Unknown funders do not contradict. */
export function fundersCompatible(a?: string | null, b?: string | null): boolean {
  const [ta, tb] = [funderTokens(a), funderTokens(b)];
  if (ta.size === 0 || tb.size === 0) return true;
  if ([...ta].some((token) => tb.has(token))) return true;
  const [fa, fb] = [funderFamilies(a), funderFamilies(b)];
  return [...fa].some((family) => fb.has(family));
}

/** The words that name the scheme, with both funders' names taken out ("PhotonQBoost OC#2 2026" vs "OC#2 2026"). */
function schemeKey(name: string | null | undefined, funders: Set<string>): string {
  return words(name)
    .filter((word) => !NAME_STOPWORDS.has(word) && !funders.has(word))
    .map(singular)
    .join(" ");
}

function daysApart(a?: string | Date | null, b?: string | Date | null): number | null {
  const [da, db] = [normalizeGrantDeadlineKey(a ?? null), normalizeGrantDeadlineKey(b ?? null)];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(da) || !/^\d{4}-\d{2}-\d{2}$/.test(db)) return null;
  return Math.abs(Date.parse(da) - Date.parse(db)) / 86_400_000;
}

/**
 * Two records of the same scheme: the title names the same scheme once both funders' names
 * are set aside, that name is specific, the funders can be one organisation, and the closing
 * dates agree to within a few days (time zones and data entry shift them by a day or two).
 *
 * With `anyDeadline`, an identical title from a compatible funder is the same scheme whatever
 * its closing date. That is right for what a business sees (one row per scheme) and wrong for
 * merging records, which could lose a second round.
 */
export function sameScheme(a: DuplicateCandidate, b: DuplicateCandidate, options: { anyDeadline?: boolean } = {}): boolean {
  if (!fundersCompatible(a.funder, b.funder)) return false;
  const funders = new Set([...funderTokens(a.funder), ...funderTokens(b.funder)]);
  const [ka, kb] = [schemeKey(a.name, funders), schemeKey(b.name, funders)];
  if (!ka || ka !== kb || isWeakIdentityKey(ka)) return false;
  const gap = daysApart(a.deadline, b.deadline);
  if (gap == null || gap <= 3) return true;
  return Boolean(options.anyDeadline) && normalizeGrantTextKey(a.name) === normalizeGrantTextKey(b.name);
}

/** Records grouped by scheme. Each group holds at least one record; order follows the input. */
export function groupDuplicates<T extends DuplicateCandidate>(items: T[], options: { anyDeadline?: boolean } = {}): T[][] {
  const parent = items.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  // Only records that share a word of their title can be the same scheme, so compare within buckets.
  const buckets = new Map<string, number[]>();
  items.forEach((item, index) => {
    for (const word of new Set(words(item.name).filter((w) => w.length >= 4 && !NAME_STOPWORDS.has(w)))) {
      (buckets.get(word) ?? buckets.set(word, []).get(word)!).push(index);
    }
  });
  const compared = new Set<string>();
  for (const indexes of buckets.values()) {
    if (indexes.length > 200) continue; // a word this common ("grant", "innovation") says nothing
    for (let i = 0; i < indexes.length; i++) {
      for (let j = i + 1; j < indexes.length; j++) {
        const [a, b] = [indexes[i], indexes[j]];
        const pair = `${a}:${b}`;
        if (compared.has(pair)) continue;
        compared.add(pair);
        if (find(a) !== find(b) && sameScheme(items[a], items[b], options)) parent[find(b)] = find(a);
      }
    }
  }
  const groups = new Map<number, T[]>();
  items.forEach((item, index) => (groups.get(find(index)) ?? groups.set(find(index), []).get(find(index))!).push(item));
  return [...groups.values()];
}

/**
 * The record to show for a scheme: the most complete and trustworthy, then the soonest closing
 * date (a business can act on it, and missing a close is worse than seeing one early), then the
 * oldest.
 */
export function preferredRecord<T extends DuplicateCandidate>(group: T[]): T {
  const closes = (item: T) => {
    const time = Date.parse(normalizeGrantDeadlineKey(item.deadline ?? null));
    return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
  };
  return [...group].sort(
    (a, b) =>
      grantRecordStrength(b as GrantDataQualityInput) - grantRecordStrength(a as GrantDataQualityInput) ||
      closes(a) - closes(b) ||
      String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")),
  )[0];
}

/**
 * One record per scheme, keeping the input order of the records kept. `prefer` picks within a
 * group (for matches: the copy this business scores highest on).
 */
export function collapseDuplicates<T extends DuplicateCandidate>(items: T[], prefer: (group: T[]) => T = preferredRecord): T[] {
  if (items.length < 2) return items;
  const keep = new Set(groupDuplicates(items, { anyDeadline: true }).map((group) => (group.length === 1 ? group[0] : prefer(group))));
  return items.filter((item) => keep.has(item));
}

/** One digest line per scheme, keeping the copy this business scores highest on. */
export function collapseDigestDuplicates<T extends { grantId: string; grantName: string; funder?: string | null; deadline?: string | null; score: number }>(items: T[]): T[] {
  const candidates = items.map((item) => ({ item, name: item.grantName, funder: item.funder ?? null, deadline: item.deadline ?? null, id: item.grantId }));
  return collapseDuplicates(candidates, (group) => [...group].sort((a, b) => b.item.score - a.item.score)[0]).map(({ item }) => item);
}
