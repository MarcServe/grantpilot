/**
 * Find the funder's own page for grants that are only known through a third-party listing.
 *
 * Dry run by default: it reads pages and prints what it would save. With --apply it stores
 * the funder page as the grant's detailUrl and records the confirmed host, after writing the
 * previous values to a backup file. --search also uses a web search (OpenAI credits) for
 * grants whose listing does not link to the funder.
 *
 *   npx tsx scripts/find-funder-links.ts --limit 40
 *   npx tsx scripts/find-funder-links.ts --limit 40 --search
 *   npx tsx scripts/find-funder-links.ts --limit 500 --search --apply
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { findFunderLink, type FunderLink, type FunderLinkGrant } from "../lib/funder-link-finder";
import { isDirectFunderUrl, resolveGrantSourceLinks } from "../lib/grant-source-links";

type GrantRow = FunderLinkGrant & { id: string; applicationUrlQuality: string | null; deadline: string | null };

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

async function fetchHtml(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; funder-link-check)", accept: "text/html,application/xhtml+xml" },
    });
    if (!response.ok) return null;
    return (await response.text()).slice(0, 600_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function webSearch(client: OpenAI) {
  return async (grant: FunderLinkGrant): Promise<string[]> => {
    const response = await client.responses.create({
      model: "gpt-4o-mini",
      tools: [{ type: "web_search_preview" }],
      input:
        `Find the official web page for the funding scheme "${grant.name}" on the website of the organisation that runs it` +
        `${grant.funder ? ` ("${grant.funder}")` : ""}. Do not return grant directories, consultancies, news sites, blogs or social media. ` +
        `Reply with up to three URLs, one per line, and nothing else. Reply NONE if you cannot find the organisation's own page.`,
    });
    return [...String(response.output_text ?? "").matchAll(/https?:\/\/[^\s)>\]"']+/g)].map((match) => match[0].replace(/[.,;]+$/, ""));
  };
}

async function main() {
  const env = { ...loadEnv(), ...process.env } as Record<string, string>;
  const apply = process.argv.includes("--apply");
  const useSearch = process.argv.includes("--search");
  const limit = flag("limit", 40);
  const offset = flag("offset", 0);
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  const search = useSearch && env.OPENAI_API_KEY ? webSearch(new OpenAI({ apiKey: env.OPENAI_API_KEY })) : undefined;

  // Grants a user can currently be shown: a closing date still ahead.
  const { data, error } = await db
    .from("Grant")
    .select("id,name,funder,deadline,applicationUrl,detailUrl,directApplicationUrl,applicationUrlQuality")
    .gte("deadline", new Date().toISOString())
    .order("deadline", { ascending: true })
    .range(offset, offset + limit * 4 - 1);
  if (error) throw new Error(error.message);
  const missing = ((data ?? []) as GrantRow[]).filter((grant) => !resolveGrantSourceLinks(grant).directUrl).slice(0, limit);
  console.log(`${(data ?? []).length} current grants read; ${missing.length} have no funder link and were checked.`);

  const results: Array<{ grant: GrantRow; link: FunderLink | null }> = [];
  const queue = [...missing];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let grant = queue.shift(); grant; grant = queue.shift()) {
        const link = await findFunderLink(grant, { fetchHtml, search }).catch(() => null);
        results.push({ grant, link });
      }
    }),
  );

  const found = results.filter((item) => item.link);
  const byMethod: Record<string, number> = {};
  for (const item of found) byMethod[item.link!.method] = (byMethod[item.link!.method] ?? 0) + 1;
  console.log(`Funder page found for ${found.length} of ${results.length}. ${JSON.stringify(byMethod)}`);
  for (const item of found.slice(0, 20)) {
    console.log(`  ${item.grant.name.slice(0, 50)} | ${String(item.grant.funder).slice(0, 26)} -> ${item.link!.url.slice(0, 80)} | ${item.link!.evidence.slice(0, 90)}`);
  }
  for (const item of results.filter((entry) => !entry.link).slice(0, 8)) {
    console.log(`  NOT FOUND ${item.grant.name.slice(0, 50)} | ${String(item.grant.funder).slice(0, 26)} | held: ${String(item.grant.applicationUrl ?? item.grant.detailUrl).slice(0, 60)}`);
  }

  if (!apply) {
    console.log("Dry run: nothing was written. Re-run with --apply to save the funder pages.");
    return;
  }

  const backupFile = path.join(process.cwd(), `funder-links-backup-${Date.now()}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(found.map((item) => ({ id: item.grant.id, detailUrl: item.grant.detailUrl ?? null, link: item.link })), null, 2));
  console.log(`Backup of ${found.length} rows written to ${backupFile}`);
  // The funderSiteHost column comes from migration 073. Without it, only links whose address
  // already belongs to the funder are saved; links accepted on page evidence wait for the column.
  const probe = await db.from("Grant").select("funderSiteHost").limit(1);
  const hasHostColumn = !probe.error;
  if (!hasHostColumn) console.log("funderSiteHost column not found: saving address-verified links only. Run migration 073 to save the rest.");
  let written = 0;
  for (const item of found) {
    const addressVerified = isDirectFunderUrl(item.link!.url, item.grant.funder);
    if (!hasHostColumn && !addressVerified) continue;
    const update: Record<string, unknown> = { detailUrl: item.link!.url };
    if (hasHostColumn) {
      update.funderSiteHost = item.link!.host;
      update.funderSiteVerifiedAt = new Date().toISOString();
    }
    const { error: updateError } = await db.from("Grant").update(update).eq("id", item.grant.id);
    if (updateError) console.error(`  failed ${item.grant.id}: ${updateError.message}`);
    else written++;
  }
  console.log(`Wrote ${written} of ${found.length} rows.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
