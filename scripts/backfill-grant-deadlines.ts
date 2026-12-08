/**
 * Find the closing date for grants that have none recorded.
 *
 * For each grant without a deadline, open the funder's own page and look for the closing date.
 * Each grant ends in one of five outcomes:
 *   deadline_found   a future closing date was read from the page
 *   expired          the page gives a closing date in the past, or says applications are closed
 *   rolling          the page says applications are open all year / on a rolling basis
 *   page_gone        the page no longer loads
 *   unknown          nothing conclusive on the page
 *
 * Dry run by default: it only reads and prints. With --apply it writes deadline_found and
 * expired results to the Grant table, after saving the previous values to a backup file.
 *
 *   npx tsx scripts/backfill-grant-deadlines.ts --limit 40
 *   npx tsx scripts/backfill-grant-deadlines.ts --limit 500 --offset 0 --apply
 *   npx tsx scripts/backfill-grant-deadlines.ts --uk --limit 2000 --apply   (UK grants only)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { isUkGrant } from "../lib/fit-readings-job";
import { isDirectFunderUrl, resolveGrantSourceLinks } from "../lib/grant-source-links";

type Outcome = "deadline_found" | "expired" | "rolling" | "page_gone" | "unknown" | "no_funder_page";

type GrantRow = {
  id: string;
  name: string;
  funder: string | null;
  applicationUrl: string | null;
  detailUrl: string | null;
  directApplicationUrl: string | null;
  applicationUrlQuality: string | null;
  url_status: string | null;
  regions?: string[] | null;
  funderLocations?: string[] | null;
  funderSiteHost?: string | null;
};

export type DeadlineReading = { outcome: Outcome; deadline: string | null; evidence: string };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_PATTERN = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)";
const DATE_PATTERNS: RegExp[] = [
  new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_PATTERN}\\.?,?\\s+(20\\d{2})\\b`, "gi"),
  new RegExp(`\\b${MONTH_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\\b`, "gi"),
  /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g,
  /\b(20\d{2})-(\d{2})-(\d{2})\b/g,
];
const DEADLINE_CUE = /(deadline|clos(?:es|ing|e)\b|closing date|applications? (?:close|must be (?:received|submitted))|apply by|submit(?:ted)? by|due (?:by|date)|open until|no later than)/i;
// Dates that follow these words are not closing dates: openings, project periods, payments.
const NOT_A_DEADLINE_CUE = /(open(?:s|ing|ed)? (?:on|from)|opened:?|will run|run(?:s|ning)? until|commenc|start(?:s|ed|ing)? (?:on|from)|launch|announc|decisions? (?:communicated|made)|published|updated)[^.]{0,40}$/i;
const CLOSED_CUE = /(applications? (?:are |is )?(?:now )?closed|this (?:competition|fund|grant|round|call|scheme|programme) (?:is|has) (?:now )?closed|closed (?:to|for) (?:new )?applications|no longer accepting applications|fund is now closed|funding round has closed|competition closed)/i;
const ROLLING_CUE = /(rolling (?:basis|deadline|programme)|open all year|apply (?:at )?any ?time|no (?:fixed |set )?(?:closing date|deadline)|applications? (?:are )?(?:accepted|considered|reviewed) (?:all|throughout the) year|always open|continuously open|ongoing basis)/i;

function monthIndex(name: string): number {
  const key = name.toLowerCase().slice(0, 3);
  return MONTHS.findIndex((month) => month.startsWith(key));
}

function toDate(match: RegExpExecArray, patternIndex: number): Date | null {
  let year: number, month: number, day: number;
  if (patternIndex === 0) { day = Number(match[1]); month = monthIndex(match[2]); year = Number(match[3]); }
  else if (patternIndex === 1) { month = monthIndex(match[1]); day = Number(match[2]); year = Number(match[3]); }
  else if (patternIndex === 2) { day = Number(match[1]); month = Number(match[2]) - 1; year = Number(match[3]); }
  else { year = Number(match[1]); month = Number(match[2]) - 1; day = Number(match[3]); }
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month, day, 23, 59, 59));
  return date.getUTCMonth() === month ? date : null;
}

/** Plain text of a page: scripts, styles and tags removed. */
export function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Read a closing date from page text. Only dates within 90 characters of a deadline word
 * count, so a publication date or an event date is not mistaken for the deadline.
 */
export function readDeadline(text: string, now = new Date()): DeadlineReading {
  const candidates: Array<{ date: Date; evidence: string }> = [];
  DATE_PATTERNS.forEach((pattern, patternIndex) => {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text))) {
      const date = toDate(match, patternIndex);
      if (!date) continue;
      const before = text.slice(Math.max(0, match.index - 90), match.index);
      const after = text.slice(match.index + match[0].length, match.index + match[0].length + 40);
      if (!DEADLINE_CUE.test(before) && !/^\s*(?:is the |is our )?(?:deadline|closing date)/i.test(after)) continue;
      if (NOT_A_DEADLINE_CUE.test(before)) continue;
      candidates.push({ date, evidence: `${before.slice(-70)}${match[0]}`.trim() });
    }
  });

  const future = candidates.filter((item) => item.date.getTime() >= now.getTime()).sort((a, b) => a.date.getTime() - b.date.getTime());
  const past = candidates.filter((item) => item.date.getTime() < now.getTime()).sort((a, b) => b.date.getTime() - a.date.getTime());
  const closed = CLOSED_CUE.exec(text);
  const rolling = ROLLING_CUE.exec(text);

  // A page that says "closed" outranks any date printed on it.
  if (closed && future.length === 0) return { outcome: "expired", deadline: past[0]?.date.toISOString() ?? null, evidence: closed[0] };
  if (future.length > 0) return { outcome: "deadline_found", deadline: future[0].date.toISOString(), evidence: future[0].evidence };
  if (rolling) return { outcome: "rolling", deadline: null, evidence: rolling[0] };
  if (past.length > 0) return { outcome: "expired", deadline: past[0].date.toISOString(), evidence: past[0].evidence };
  return { outcome: "unknown", deadline: null, evidence: "" };
}

async function fetchPage(url: string): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; grant-deadline-check)", accept: "text/html,application/xhtml+xml" },
    });
    const body = response.ok ? await response.text() : "";
    return { ok: response.ok, status: response.status, text: pageText(body).slice(0, 200_000) };
  } catch {
    return { ok: false, status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

function loadEnv(): Record<string, string> {
  const file = [".env.local", ".env"].map((name) => path.join(process.cwd(), name)).find((candidate) => fs.existsSync(candidate));
  if (!file) return {};
  return Object.fromEntries(
    fs.readFileSync(file, "utf8").split("\n").filter((line) => /^[A-Z_]+=/.test(line)).map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).trim().replace(/^["']|["']$/g, "")];
    }),
  );
}

function flag(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : NaN;
  return Number.isFinite(value) ? value : fallback;
}

async function main() {
  const env = { ...loadEnv(), ...process.env } as Record<string, string>;
  const apply = process.argv.includes("--apply");
  const limit = flag("limit", 40);
  const offset = flag("offset", 0);
  const ukOnly = process.argv.includes("--uk");
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

  const { data, error } = await db
    .from("Grant")
    .select("id,name,funder,applicationUrl,detailUrl,directApplicationUrl,applicationUrlQuality,url_status,regions,funderLocations,funderSiteHost")
    .is("deadline", null)
    .not("url_status", "in", "(dead,expired)")
    .order("createdAt", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  // With --uk, only grants for UK businesses (most customers are in the UK).
  const grants = ((data ?? []) as GrantRow[]).filter((grant) => {
    if (!ukOnly) return true;
    const url = resolveGrantSourceLinks(grant).sourceUrl ?? grant.applicationUrl ?? "";
    return isUkGrant(grant as unknown as Record<string, unknown>, url);
  });

  const results: Array<{ grant: GrantRow; url: string | null; reading: DeadlineReading }> = [];
  const queue = [...grants];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let grant = queue.shift(); grant; grant = queue.shift()) {
        const links = resolveGrantSourceLinks(grant);
        const url = links.directUrl ?? [grant.detailUrl, grant.applicationUrl].find((candidate) => isDirectFunderUrl(candidate, grant.funder)) ?? null;
        if (!url) {
          results.push({ grant, url: null, reading: { outcome: "no_funder_page", deadline: null, evidence: "" } });
          continue;
        }
        const page = await fetchPage(url);
        const reading: DeadlineReading = !page.ok
          ? { outcome: page.status === 404 || page.status === 410 ? "page_gone" : "unknown", deadline: null, evidence: `HTTP ${page.status || "no response"}` }
          : readDeadline(page.text);
        results.push({ grant, url, reading });
      }
    }),
  );

  const counts: Record<string, number> = {};
  for (const result of results) counts[result.reading.outcome] = (counts[result.reading.outcome] ?? 0) + 1;
  console.log(`Checked ${results.length} ${ukOnly ? "UK " : ""}grants with no deadline (offset ${offset}).`);
  console.log(JSON.stringify(counts));
  for (const result of results.filter((item) => item.reading.outcome === "deadline_found" || item.reading.outcome === "expired" || item.reading.outcome === "rolling").slice(0, 25)) {
    console.log(`  ${result.reading.outcome.padEnd(14)} ${String(result.reading.deadline ?? "").slice(0, 10).padEnd(10)} | ${result.grant.name.slice(0, 60)} | "${result.reading.evidence.slice(-90)}"`);
  }

  if (!apply) {
    console.log("Dry run: nothing was written. Re-run with --apply to save deadline_found and expired results.");
    return;
  }

  const changes = results.filter((item) => item.reading.outcome === "deadline_found" || item.reading.outcome === "expired" || item.reading.outcome === "page_gone");
  // Backups go outside the repository, so they are never committed.
  const backupDir = path.join(os.homedir(), "Downloads", "grantscopilot-deadline-backfill");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `grant-deadline-backfill-backup-${Date.now()}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(changes.map((item) => ({ id: item.grant.id, deadline: null, url_status: item.grant.url_status, reading: item.reading, url: item.url })), null, 2));
  console.log(`Backup of ${changes.length} rows written to ${backupFile}`);
  let written = 0;
  for (const item of changes) {
    const update: Record<string, unknown> = { url_checked_at: new Date().toISOString() };
    if (item.reading.outcome === "deadline_found") update.deadline = item.reading.deadline;
    if (item.reading.outcome === "expired") { update.url_status = "expired"; if (item.reading.deadline) update.deadline = item.reading.deadline; }
    if (item.reading.outcome === "page_gone") update.url_status = "dead";
    // Only fill rows that still have no deadline, so a value added meanwhile is never overwritten.
    const { error: updateError } = await db.from("Grant").update(update).eq("id", item.grant.id).is("deadline", null);
    if (updateError) console.error(`  failed ${item.grant.id}: ${updateError.message}`);
    else written++;
  }
  console.log(`Wrote ${written} of ${changes.length} rows.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
