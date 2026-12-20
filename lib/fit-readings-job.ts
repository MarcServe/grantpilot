import { readablePageText } from "@/lib/funding-amount-finder";
import { fitReadingPrompt, verifyFitReading, type FitReading } from "@/lib/fit-terms-reader";
import { isGrantRecommendableNow } from "@/lib/grant-actionability";
import { collapseDuplicates } from "@/lib/grant-duplicates";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import { funderOutsideUk } from "@/lib/constants";
import { fetchGrantsGovRecord, grantsGovRecordText } from "@/lib/grants-gov-record";
import { getOpenAIClient } from "@/lib/openai-client";
import { grantsGovOpportunityId } from "@/lib/url-health-check";

/**
 * The background job that reads the funder's page for grants that do not have a reading yet.
 *
 * Each run takes a small batch: grants a business can be shown, with a funder page, no stored
 * reading, and no failed attempt in the last month. A failed attempt (page unreadable, or the
 * page does not name the grant) is recorded so the same page is not paid for again every run.
 *
 * Most customers are in the UK, so UK grants take the batch first, then other readable pages.
 * Grants.gov opportunities are read from the Grants.gov record service, and only fill the places
 * a run has left over.
 */

export const FIT_READING_RETRY_DAYS = 30;
/** Pages that cannot be read without running their own scripts. Never fetched as web pages. */
const UNREADABLE_HOSTS = /(^|\.)grants\.gov$/i;
const NEEDS_SCRIPTS = "page needs scripts to read";
const UK_PLACE = /^(uk|uk-wide|united kingdom|great britain|england|scotland|wales|northern ireland)$/i;

type GrantRow = Record<string, unknown> & { id: string; name: string; funder?: string | null };
export type FitReadingAttempt = { at: string; note: string };
export type FitReadingOutcome = { grantId: string; name: string; url: string; note: string; reading: FitReading | null };

type Db = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the Supabase client, loosely typed
};

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; GrantsCopilot fit check)", accept: "text/html,application/xhtml+xml" },
    });
    if (!response.ok || !/html/i.test(response.headers.get("content-type") ?? "")) return null;
    return (await response.text()).slice(0, 900_000);
  } catch {
    return null;
  }
}

/** Read one grant's funder page. Never throws: a failure comes back as a note. */
export async function readFitReadingForGrant(grant: GrantRow, url: string): Promise<{ reading: FitReading | null; note: string }> {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return { reading: null, note: "funder link is not a web address" };
  }
  let text: string;
  if (UNREADABLE_HOSTS.test(host)) {
    const opportunityId = grantsGovOpportunityId(url);
    if (opportunityId == null) return { reading: null, note: NEEDS_SCRIPTS };
    const record = await fetchGrantsGovRecord(opportunityId);
    if (!record) return { reading: null, note: "Grants.gov record could not be read" };
    text = grantsGovRecordText(record);
    if (text.length < 200) return { reading: null, note: "Grants.gov record has too little text" };
  } else {
    const html = await fetchHtml(url);
    if (!html) return { reading: null, note: "page could not be read" };
    text = readablePageText(html);
    if (text.length < 400) return { reading: null, note: "page has too little text" };
  }
  try {
    const openai = await getOpenAIClient();
    const response = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        temperature: 0,
        max_tokens: 2500,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: fitReadingPrompt({ name: grant.name, funder: grant.funder ?? null }, text) }],
      },
      { timeout: 90_000, maxRetries: 1 },
    );
    const checked = verifyFitReading(JSON.parse(response.choices[0]?.message?.content ?? "{}"), text, { name: grant.name }, url);
    return "rejected" in checked ? { reading: null, note: checked.rejected } : { reading: checked, note: "read" };
  } catch (error) {
    // A model failure (no credits, timeout) is not recorded as an attempt, so the grant is retried.
    return { reading: null, note: `model call failed: ${error instanceof Error ? error.message.slice(0, 80) : "unknown"}` };
  }
}

/**
 * True when a recorded failed attempt is recent enough to skip the grant this run. A Grants.gov
 * page set aside before its record could be read (note "page needs scripts to read") is not
 * skipped when the page carries a record number, because the record can now be read.
 */
export function recentlyAttempted(attempt: unknown, now = new Date(), url?: string): boolean {
  const note = (attempt as FitReadingAttempt | null)?.note;
  if (note === NEEDS_SCRIPTS && url && grantsGovOpportunityId(url) != null) return false;
  const at = Date.parse(String((attempt as FitReadingAttempt | null)?.at ?? ""));
  return Number.isFinite(at) && now.getTime() - at < FIT_READING_RETRY_DAYS * 86_400_000;
}

/** Grants that need a reading, in order of closing date. */
type Waiting = { grant: GrantRow; url: string; criteria: Record<string, unknown> };

/** Where a page is read from: the web page, the Grants.gov record, or nowhere. */
function readSource(url: string): "page" | "record" | "none" {
  try {
    if (!UNREADABLE_HOSTS.test(new URL(url).hostname)) return "page";
    return grantsGovOpportunityId(url) != null ? "record" : "none";
  } catch {
    return "none";
  }
}

/**
 * A grant for UK businesses: a .uk funder page, or a UK place in its regions or funder locations,
 * unless the funder's own location is outside the UK.
 */
export function isUkGrant(grant: Record<string, unknown>, url: string): boolean {
  const hosts = [url, grant.funderSiteHost, grant.applicationUrl].map((value) => {
    const text = String(value ?? "").trim().toLowerCase();
    try {
      return text ? new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname : "";
    } catch {
      return "";
    }
  });
  if (hosts.some((name) => name.endsWith(".uk"))) return true;
  // A funder that names only places outside the UK is not a UK grant, whatever its regions say.
  if (funderOutsideUk(grant.funderLocations as string[] | null | undefined)) return false;
  const places = [grant.regions, grant.funderLocations].flatMap((list) => (Array.isArray(list) ? list : []));
  return places.some((place) => UK_PLACE.test(String(place).trim()));
}

/**
 * Grants that need a reading: UK grants first, then other web pages, then Grants.gov records,
 * each in order of closing date, with open-all-year schemes after the dated ones. Pages that cannot be read at all are returned separately: they
 * are recorded straight away and never take a place in the batch.
 */
export async function grantsNeedingFitReading(db: Db, limit: number, now = new Date()): Promise<Waiting[] & { unreadable?: Waiting[] }> {
  const rows: GrantRow[] = [];
  for (let from = 0; ; from += 500) {
    // Open-all-year schemes have no closing date, so they are fetched too (they sort last).
    const { data, error } = await db
      .from("Grant")
      .select("*")
      .or(`deadline.gt.${now.toISOString()},deadline.is.null`)
      .order("deadline")
      .order("id")
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as GrantRow[]));
    if (!data || data.length < 500) break;
  }
  const usable = collapseDuplicates(
    // Grants with a placeholder date are still read, so the funder page can confirm the real one.
    rows.filter((grant) => isGrantRecommendableNow(grant, new Date(), { allowPlaceholderDeadline: true }) && resolveGrantSourceLinks(grant).directUrl) as Array<GrantRow & { name: string }>,
  );
  const uk: Waiting[] = [];
  const otherPages: Waiting[] = [];
  const records: Waiting[] = [];
  const unreadable: Waiting[] = [];
  // Every waiting grant is looked at, so a UK grant closing later still comes before a US one.
  for (let i = 0; i < usable.length && uk.length < limit; i += 100) {
    const chunk = usable.slice(i, i + 100);
    const { data, error } = await db
      .from("grant_ai_intelligence")
      .select("grant_id, extracted_criteria")
      .in("grant_id", chunk.map((grant) => grant.id));
    if (error) throw new Error(error.message);
    const criteriaById = new Map(((data ?? []) as Array<{ grant_id: string; extracted_criteria: Record<string, unknown> | null }>).map((row) => [row.grant_id, row.extracted_criteria ?? {}]));
    for (const grant of chunk) {
      // A reading is stored on the grant's intelligence row, so a grant without one waits for it.
      const criteria = criteriaById.get(grant.id);
      if (!criteria || criteria.fitReading) continue;
      const url = resolveGrantSourceLinks(grant).directUrl!;
      if (recentlyAttempted(criteria.fitReadingAttempt, now, url)) continue;
      const item = { grant, url, criteria };
      const source = readSource(url);
      if (source === "none") {
        unreadable.push(item);
      } else if (source === "record") records.push(item);
      else if (isUkGrant(grant, url)) uk.push(item);
      else otherPages.push(item);
    }
  }
  const picked: Waiting[] & { unreadable?: Waiting[] } = [...uk, ...otherPages, ...records].slice(0, limit);
  picked.unreadable = unreadable;
  return picked;
}

/** One run: read a batch and store each reading, or the failed attempt, on the intelligence row. */
export async function runFitReadingQueue(db: Db, options: { limit?: number; concurrency?: number; apply?: boolean } = {}) {
  const limit = Math.max(1, Math.min(50, options.limit ?? 10));
  const batch = await grantsNeedingFitReading(db, limit);
  const outcomes: FitReadingOutcome[] = [];
  // Pages that need scripts: recorded without fetching, so they stop being picked.
  for (const item of batch.unreadable ?? []) {
    outcomes.push({ grantId: item.grant.id, name: item.grant.name, url: item.url, note: NEEDS_SCRIPTS, reading: null });
    if (options.apply === false) continue;
    await db
      .from("grant_ai_intelligence")
      .update({ extracted_criteria: { ...item.criteria, fitReadingAttempt: { at: new Date().toISOString(), note: NEEDS_SCRIPTS } satisfies FitReadingAttempt } })
      .eq("grant_id", item.grant.id);
  }
  const queue = [...batch];
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(5, options.concurrency ?? 4)) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { reading, note } = await readFitReadingForGrant(item.grant, item.url);
        outcomes.push({ grantId: item.grant.id, name: item.grant.name, url: item.url, note, reading });
        if (options.apply === false || note.startsWith("model call failed")) continue;
        const next: Record<string, unknown> = { ...item.criteria };
        if (reading) {
          const { dropped, ...stored } = reading;
          void dropped;
          next.fitReading = stored;
          delete next.fitReadingAttempt;
        } else {
          next.fitReadingAttempt = { at: new Date().toISOString(), note } satisfies FitReadingAttempt;
        }
        await db.from("grant_ai_intelligence").update({ extracted_criteria: next }).eq("grant_id", item.grant.id);
      }
    }),
  );
  const notes: Record<string, number> = {};
  for (const outcome of outcomes) notes[outcome.note] = (notes[outcome.note] ?? 0) + 1;
  return {
    checked: outcomes.length,
    fetched: outcomes.filter((outcome) => outcome.note !== NEEDS_SCRIPTS).length,
    read: outcomes.filter((outcome) => outcome.reading).length,
    notes,
    outcomes,
  };
}
