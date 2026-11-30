/**
 * Find the funding amount for open grants that hold none, from the funder's own page.
 *
 * Dry run by default: it reads pages, checks every proposed amount against the page text and
 * writes a report. Nothing is saved. With --apply it stores the verified amounts after writing
 * the previous values to a backup file.
 *
 *   npx tsx scripts/find-funding-amounts.ts --limit 40
 *   npx tsx scripts/find-funding-amounts.ts --limit 700 --out ~/Downloads/funding-amounts
 *   npx tsx scripts/find-funding-amounts.ts --limit 700 --host grants.gov
 *   npx tsx scripts/find-funding-amounts.ts --from ~/Downloads/funding-amounts/funding-amounts-dry-run.json --apply
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { fundingFromGrantsGovRecord, fundingPrompt, grantsGovOpportunityId, readablePageText, verifyFunding, type FundingFinding } from "../lib/funding-amount-finder";
import { resolveGrantSourceLinks } from "../lib/grant-source-links";

type GrantRow = {
  id: string; name: string; funder: string | null; deadline: string | null;
  applicationUrl: string | null; detailUrl: string | null; directApplicationUrl: string | null;
  applicationUrlQuality: string | null; funderSiteHost: string | null;
  amount: number | null; applicantMaxAmount: number | null; applicantTypicalAmount: number | null; programmeTotalAmount: number | null;
  fundingValueType: string | null; fundingValueEvidence: string | null;
};
type Result = { grant: GrantRow; url: string | null; finding: FundingFinding | null; note: string };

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

function numberFlag(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : NaN;
  return Number.isFinite(value) ? value : fallback;
}

function textFlag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? null : null;
}

async function fetchHtml(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; funding-amount-check)", accept: "text/html,application/xhtml+xml" },
    });
    if (!response.ok || !/html/i.test(response.headers.get("content-type") ?? "")) return null;
    return (await response.text()).slice(0, 800_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const hasAmount = (grant: GrantRow) => [grant.amount, grant.applicantMaxAmount, grant.applicantTypicalAmount, grant.programmeTotalAmount].some((value) => Number(value) > 0);

function csv(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

async function main() {
  const env = { ...loadEnv(), ...process.env } as Record<string, string>;
  const apply = process.argv.includes("--apply");
  const limit = numberFlag("limit", 40);
  const offset = numberFlag("offset", 0);
  const outDir = (textFlag("out") ?? "").replace(/^~/, os.homedir());
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

  const rows: GrantRow[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db
      .from("Grant")
      .select("id,name,funder,deadline,applicationUrl,detailUrl,directApplicationUrl,applicationUrlQuality,funderSiteHost,amount,applicantMaxAmount,applicantTypicalAmount,programmeTotalAmount,fundingValueType,fundingValueEvidence")
      .gt("deadline", new Date().toISOString())
      .order("deadline", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as GrantRow[]));
    if (!data || data.length < 500) break;
  }
  const missing = rows.filter((grant) => !hasAmount(grant));
  const hostFilter = textFlag("host");
  const pool = hostFilter ? missing.filter((grant) => (resolveGrantSourceLinks(grant).directUrl ?? "").includes(hostFilter)) : missing;
  const batch = pool.slice(offset, offset + limit);
  console.log(`${rows.length} open grants; ${missing.length} hold no funding amount; checking ${batch.length}.`);

  const results: Result[] = [];
  // --from applies a report that has already been reviewed, without reading the pages again.
  const fromFile = (textFlag("from") ?? "").replace(/^~/, os.homedir());
  const reviewed = fromFile
    ? new Map((JSON.parse(fs.readFileSync(fromFile, "utf8")) as Array<{ id: string; url: string | null; note: string; finding: FundingFinding | null }>).map((item) => [item.id, item]))
    : null;
  if (reviewed) {
    for (const grant of missing) {
      const item = reviewed.get(grant.id);
      if (item) results.push({ grant, url: item.url, finding: item.finding, note: item.note });
    }
    console.log(`Using the reviewed report: ${results.filter((item) => item.finding).length} verified amounts for grants that still hold none.`);
  }
  const queue = reviewed ? [] : [...batch];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let grant = queue.shift(); grant; grant = queue.shift()) {
        // Only the funder's own page counts as a source.
        const url = resolveGrantSourceLinks(grant).directUrl;
        if (!url) { results.push({ grant, url: null, finding: null, note: "no funder page held" }); continue; }
        const opportunityId = grantsGovOpportunityId(url);
        if (opportunityId != null) {
          const record = await fetch("https://api.grants.gov/v1/api/fetchOpportunity", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ opportunityId }),
            signal: AbortSignal.timeout(20_000),
          }).then((response) => (response.ok ? response.json() : null)).catch(() => null);
          const checked = record ? fundingFromGrantsGovRecord((record as { data?: unknown }).data, grant.name) : { rejected: "page could not be read" };
          results.push("rejected" in checked ? { grant, url, finding: null, note: checked.rejected } : { grant, url, finding: checked, note: "verified" });
          continue;
        }
        const html = await fetchHtml(url);
        if (!html) { results.push({ grant, url, finding: null, note: "page could not be read" }); continue; }
        const text = readablePageText(html);
        if (text.length < 300) { results.push({ grant, url, finding: null, note: "page has too little text" }); continue; }
        try {
          const response = await openai.chat.completions.create(
            { model: "gpt-4o-mini", temperature: 0, max_tokens: 300, response_format: { type: "json_object" }, messages: [{ role: "user", content: fundingPrompt(grant, text) }] },
            { timeout: 45_000, maxRetries: 1 },
          );
          const checked = verifyFunding(JSON.parse(response.choices[0]?.message?.content ?? "{}"), text, grant.name);
          results.push("rejected" in checked ? { grant, url, finding: null, note: checked.rejected } : { grant, url, finding: checked, note: "verified" });
        } catch (error) {
          results.push({ grant, url, finding: null, note: `model call failed: ${error instanceof Error ? error.message.slice(0, 60) : "unknown"}` });
        }
        if (results.length % 50 === 0) console.log(`  ${results.length}/${batch.length} checked`);
      }
    }),
  );

  const found = results.filter((item) => item.finding);
  const notes: Record<string, number> = {};
  for (const item of results) notes[item.note] = (notes[item.note] ?? 0) + 1;
  console.log(`Amount verified for ${found.length} of ${results.length}.`);
  console.log(Object.entries(notes).sort((a, b) => b[1] - a[1]).map(([note, count]) => `  ${count}  ${note}`).join("\n"));
  for (const item of found.slice(0, 40)) {
    console.log(`  ${item.grant.name.slice(0, 46)} | ${item.finding!.currency} ${item.finding!.amount.toLocaleString("en-GB")} ${item.finding!.type} | "${item.finding!.evidence.slice(0, 110)}"`);
  }

  if (outDir && !reviewed) {
    fs.mkdirSync(outDir, { recursive: true });
    const lines = ["grant,funder,result,currency,amount,type,quote,page,id"];
    for (const item of results) {
      lines.push([item.grant.name, item.grant.funder, item.note, item.finding?.currency, item.finding?.amount, item.finding?.type, item.finding?.evidence, item.url, item.grant.id].map(csv).join(","));
    }
    fs.writeFileSync(path.join(outDir, "funding-amounts-dry-run.csv"), lines.join("\n"));
    fs.writeFileSync(path.join(outDir, "funding-amounts-dry-run.json"), JSON.stringify(results.map((item) => ({ id: item.grant.id, name: item.grant.name, funder: item.grant.funder, url: item.url, note: item.note, finding: item.finding })), null, 2));
    console.log(`Report written to ${outDir}`);
  }

  if (!apply) {
    console.log("Dry run: nothing was written. Re-run with --apply to save the verified amounts.");
    return;
  }

  const backupDir = outDir || (fromFile ? path.dirname(fromFile) : process.cwd());
  const backupFile = path.join(backupDir, `funding-amounts-backup-${Date.now()}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(found.map((item) => ({ ...item.grant, finding: item.finding })), null, 2));
  console.log(`Backup of ${found.length} rows written to ${backupFile}`);
  let written = 0;
  for (const item of found) {
    const finding = item.finding!;
    const column = finding.type === "applicant_max" ? "applicantMaxAmount" : finding.type === "applicant_typical" ? "applicantTypicalAmount" : "programmeTotalAmount";
    const update: Record<string, unknown> = { [column]: finding.amount, fundingValueType: finding.type, fundingValueEvidence: finding.evidence };
    // The legacy amount is what one applicant can get, so a whole-pot figure is kept out of it.
    if (finding.type !== "programme_total") update.amount = finding.amount;
    // Only rows that still hold no amount are touched.
    const { error } = await db.from("Grant").update(update).eq("id", item.grant.id).is("applicantMaxAmount", null).is("applicantTypicalAmount", null).is("programmeTotalAmount", null);
    if (error) console.log(`  failed ${item.grant.id}: ${error.message}`);
    else written += 1;
  }
  console.log(`Saved ${written} amounts.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
