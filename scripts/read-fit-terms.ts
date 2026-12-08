/**
 * Read each grant's rules and terms from the funder's own page, sorted into the twelve fit areas.
 *
 * Dry run by default: reads pages, checks every quote against the page and writes a report.
 * Nothing is saved. With --apply it stores the reading in grant_ai_intelligence.extracted_criteria
 * under "fitReading", keeping every other key, after writing the previous values to a backup.
 *
 *   npx tsx scripts/read-fit-terms.ts --limit 25 --out ~/Downloads/fit-readings
 *   npx tsx scripts/read-fit-terms.ts --limit 900 --apply --out ~/Downloads/fit-readings
 *
 * --shape reads grants that already have a reading again, and adds only the application's shape
 * (questions, word limit, pages, stages, interview) to it. Every existing rule and term is kept.
 *
 *   npx tsx scripts/read-fit-terms.ts --shape --limit 300 --out ~/Downloads/fit-shape
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { readablePageText } from "../lib/funding-amount-finder";
import { fitReadingPrompt, verifyFitReading, type FitReading } from "../lib/fit-terms-reader";
import { isGrantRecommendableNow } from "../lib/grant-actionability";
import { resolveGrantSourceLinks } from "../lib/grant-source-links";
import { collapseDuplicates } from "../lib/grant-duplicates";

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
const SHAPE_KEYS = ["questions", "wordLimit", "pages", "stages", "interview"] as const;
const flag = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] ?? null : null; };

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; fit-terms-check)", accept: "text/html,application/xhtml+xml" },
    });
    if (!response.ok || !/html/i.test(response.headers.get("content-type") ?? "")) return null;
    return (await response.text()).slice(0, 900_000);
  } catch {
    return null;
  }
}

type Row = Record<string, unknown> & { id: string; name: string };
type Result = { grant: Row; url: string | null; reading: FitReading | null; note: string };

async function main() {
  const env = { ...loadEnv(), ...process.env } as Record<string, string>;
  const apply = process.argv.includes("--apply");
  const shapeOnly = process.argv.includes("--shape");
  const limit = Number(flag("limit") ?? 25);
  const outDir = (flag("out") ?? "").replace(/^~/, os.homedir());
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

  const rows: Row[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("Grant").select("*").gt("deadline", new Date().toISOString()).order("deadline").order("id").range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  // One reading per scheme, for grants a business can be shown, that have a funder page.
  const usable = collapseDuplicates(rows.filter((grant) => isGrantRecommendableNow(grant) && resolveGrantSourceLinks(grant).directUrl));
  const existing = new Map<string, Record<string, unknown> | null>();
  for (let i = 0; i < usable.length; i += 100) {
    const { data: intel, error } = await db.from("grant_ai_intelligence").select("grant_id, extracted_criteria").in("grant_id", usable.slice(i, i + 100).map((g) => g.id));
    if (error) throw new Error(error.message);
    for (const row of intel ?? []) existing.set(row.grant_id, row.extracted_criteria as Record<string, unknown> | null);
  }
  const host = flag("host");
  const batch = usable
    .filter((grant) => existing.has(grant.id) && (shapeOnly ? Boolean(existing.get(grant.id)?.fitReading) : !existing.get(grant.id)?.fitReading))
    .filter((grant) => !host || (resolveGrantSourceLinks(grant).directUrl ?? "").includes(host))
    .slice(0, limit);
  console.log(`${usable.length} usable schemes with a funder page; ${batch.length} to read.`);

  const results: Result[] = [];
  const queue = [...batch];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let grant = queue.shift(); grant; grant = queue.shift()) {
      const url = resolveGrantSourceLinks(grant).directUrl!;
      const html = await fetchHtml(url);
      if (!html) { results.push({ grant, url, reading: null, note: "page could not be read" }); continue; }
      const text = readablePageText(html);
      if (text.length < 400) { results.push({ grant, url, reading: null, note: "page has too little text" }); continue; }
      try {
        const response = await openai.chat.completions.create(
          { model: "gpt-4o-mini", temperature: 0, max_tokens: 2500, response_format: { type: "json_object" }, messages: [{ role: "user", content: fitReadingPrompt(grant as { name: string; funder?: string | null }, text) }] },
          { timeout: 90_000, maxRetries: 1 },
        );
        const checked = verifyFitReading(JSON.parse(response.choices[0]?.message?.content ?? "{}"), text, grant as { name: string }, url);
        results.push("rejected" in checked ? { grant, url, reading: null, note: checked.rejected } : { grant, url, reading: checked, note: "read" });
      } catch (error) {
        results.push({ grant, url, reading: null, note: `model call failed: ${error instanceof Error ? error.message.slice(0, 60) : "unknown"}` });
      }
    }
  }));

  const read = results.filter((r) => r.reading);
  const notes: Record<string, number> = {};
  for (const r of results) notes[r.note] = (notes[r.note] ?? 0) + 1;
  const ruleCount = read.reduce((sum, r) => sum + r.reading!.rules.length, 0);
  const termCount: Record<string, number> = {};
  for (const r of read) for (const key of Object.keys(r.reading!.terms)) termCount[key] = (termCount[key] ?? 0) + 1;
  if (shapeOnly) {
    const withShape = read.filter((r) => SHAPE_KEYS.some((key) => r.reading!.terms[key]));
    console.log(`With an application shape: ${withShape.length} of ${read.length}.`);
    for (const r of withShape.slice(0, 15)) {
      console.log(`  ${r.grant.name.slice(0, 55)} | ${SHAPE_KEYS.filter((key) => r.reading!.terms[key]).map((key) => `${key}=${r.reading!.terms[key]!.count ?? r.reading!.terms[key]!.kind} “${r.reading!.terms[key]!.quote.slice(0, 60)}”`).join(" ; ")}`);
    }
  }
  const droppedCount = read.reduce((sum, r) => sum + (r.reading!.dropped?.length ?? 0), 0);
  console.log(`Read ${read.length} of ${results.length}. Rules kept ${ruleCount}, dropped ${droppedCount}.`, notes);
  console.log("Terms found:", termCount);

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "fit-readings-dry-run.json"), JSON.stringify(results.map((r) => ({ id: r.grant.id, name: r.grant.name, url: r.url, note: r.note, reading: r.reading })), null, 2));
    console.log(`Report written to ${outDir}`);
  }
  if (!apply) { console.log("Dry run: nothing was written."); return; }

  const backup = path.join(outDir || process.cwd(), `fit-readings-backup-${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(read.map((r) => ({ id: r.grant.id, extracted_criteria: existing.get(r.grant.id) ?? null })), null, 2));
  let written = 0;
  for (const r of read) {
    const { dropped, ...stored } = r.reading!;
    void dropped;
    const before = existing.get(r.grant.id) ?? {};
    // --shape: keep the stored reading, and add only the shape terms the new read found.
    const previous = before.fitReading as { terms?: Record<string, unknown> } | undefined;
    const fitReading = shapeOnly && previous
      ? { ...previous, terms: { ...(previous.terms ?? {}), ...Object.fromEntries(SHAPE_KEYS.filter((key) => stored.terms[key]).map((key) => [key, stored.terms[key]])) } }
      : stored;
    if (shapeOnly && !SHAPE_KEYS.some((key) => stored.terms[key])) continue;
    const merged = { ...before, fitReading };
    const { error } = await db.from("grant_ai_intelligence").update({ extracted_criteria: merged }).eq("grant_id", r.grant.id);
    if (error) console.log("failed", r.grant.id, error.message); else written++;
  }
  console.log(`Saved ${written} readings. Backup: ${backup}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
