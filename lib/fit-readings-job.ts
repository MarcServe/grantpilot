import { readablePageText } from "@/lib/funding-amount-finder";
import { fitReadingPrompt, verifyFitReading, type FitReading } from "@/lib/fit-terms-reader";
import { isGrantRecommendableNow } from "@/lib/grant-actionability";
import { collapseDuplicates } from "@/lib/grant-duplicates";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import { getOpenAIClient } from "@/lib/openai-client";

/**
 * The background job that reads the funder's page for grants that do not have a reading yet.
 *
 * Each run takes a small batch: grants a business can be shown, with a funder page, no stored
 * reading, and no failed attempt in the last month. A failed attempt (page unreadable, or the
 * page does not name the grant) is recorded so the same page is not paid for again every run.
 */

export const FIT_READING_RETRY_DAYS = 30;
/** Pages that cannot be read without running their own scripts. Recorded, never fetched. */
const UNREADABLE_HOSTS = /(^|\.)grants\.gov$/i;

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
  if (UNREADABLE_HOSTS.test(host)) return { reading: null, note: "page needs scripts to read" };
  const html = await fetchHtml(url);
  if (!html) return { reading: null, note: "page could not be read" };
  const text = readablePageText(html);
  if (text.length < 400) return { reading: null, note: "page has too little text" };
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

/** True when a recorded failed attempt is recent enough to skip the grant this run. */
export function recentlyAttempted(attempt: unknown, now = new Date()): boolean {
  const at = Date.parse(String((attempt as FitReadingAttempt | null)?.at ?? ""));
  return Number.isFinite(at) && now.getTime() - at < FIT_READING_RETRY_DAYS * 86_400_000;
}

/** Grants that need a reading, in order of closing date. */
type Waiting = { grant: GrantRow; url: string; criteria: Record<string, unknown> };

function isUnreadable(url: string): boolean {
  try {
    return UNREADABLE_HOSTS.test(new URL(url).hostname);
  } catch {
    return true;
  }
}

/**
 * Grants that need a reading, in order of closing date. Pages that cannot be read are returned
 * separately: they are recorded straight away and never take a place in the batch.
 */
export async function grantsNeedingFitReading(db: Db, limit: number, now = new Date()): Promise<Waiting[] & { unreadable?: Waiting[] }> {
  const rows: GrantRow[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("Grant").select("*").gt("deadline", now.toISOString()).order("deadline").order("id").range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as GrantRow[]));
    if (!data || data.length < 500) break;
  }
  const usable = collapseDuplicates(
    rows.filter((grant) => isGrantRecommendableNow(grant) && resolveGrantSourceLinks(grant).directUrl) as Array<GrantRow & { name: string }>,
  );
  const picked: Waiting[] & { unreadable?: Waiting[] } = [];
  const unreadable: Waiting[] = [];
  for (let i = 0; i < usable.length && picked.length < limit; i += 100) {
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
      if (!criteria || criteria.fitReading || recentlyAttempted(criteria.fitReadingAttempt, now)) continue;
      const url = resolveGrantSourceLinks(grant).directUrl!;
      if (isUnreadable(url)) {
        unreadable.push({ grant, url, criteria });
        continue;
      }
      picked.push({ grant, url, criteria });
      if (picked.length >= limit) break;
    }
  }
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
    outcomes.push({ grantId: item.grant.id, name: item.grant.name, url: item.url, note: "page needs scripts to read", reading: null });
    if (options.apply === false) continue;
    await db
      .from("grant_ai_intelligence")
      .update({ extracted_criteria: { ...item.criteria, fitReadingAttempt: { at: new Date().toISOString(), note: "page needs scripts to read" } satisfies FitReadingAttempt } })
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
    fetched: outcomes.filter((outcome) => outcome.note !== "page needs scripts to read").length,
    read: outcomes.filter((outcome) => outcome.reading).length,
    notes,
    outcomes,
  };
}
