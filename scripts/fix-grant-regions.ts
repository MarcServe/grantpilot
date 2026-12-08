/**
 * Correct grants whose regions say the UK while their funder is elsewhere.
 *
 * Ingestion used to fill in ["England"] for every grant that arrived without regions, so US
 * grants from Grants.gov carry regions ["England"] next to funderLocations ["US"]. The region
 * check then lets them through for English businesses and their amounts read as pounds.
 *
 * Only grants whose funder location rules the UK out and whose regions are all UK places are
 * changed: their regions become the funder's own place (e.g. ["United States"]).
 *
 * Dry run by default. With --apply it saves the old values to a backup file first.
 *
 *   npx tsx scripts/fix-grant-regions.ts
 *   npx tsx scripts/fix-grant-regions.ts --apply
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { defaultGrantRegions, funderOutsideUk } from "../lib/constants";

config({ path: ".env.local", quiet: true });
const apply = process.argv.includes("--apply");
const UK_PLACE = /^(uk|uk-wide|united kingdom|great britain|england|scotland|wales|northern ireland)$/i;

type Row = { id: string; name: string; regions: string[] | null; funderLocations: string[] | null };

async function main() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("Grant").select("id, name, regions, funderLocations").order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  const wrong = rows.filter((row) => {
    const regions = (row.regions ?? []).map((region) => String(region).trim()).filter(Boolean);
    return funderOutsideUk(row.funderLocations) && regions.length > 0 && regions.every((region) => UK_PLACE.test(region));
  });
  const changes = wrong.map((row) => ({ id: row.id, name: row.name, funderLocations: row.funderLocations, from: row.regions, to: defaultGrantRegions(row.funderLocations) }));
  const byChange: Record<string, number> = {};
  for (const change of changes) {
    const key = `${JSON.stringify(change.from)} -> ${JSON.stringify(change.to)} (funder ${JSON.stringify(change.funderLocations)})`;
    byChange[key] = (byChange[key] ?? 0) + 1;
  }
  console.log({ grants: rows.length, toCorrect: changes.length, byChange });
  console.log("examples:", changes.slice(0, 5).map((change) => change.name));
  if (!apply || changes.length === 0) {
    console.log(apply ? "Nothing to change." : "Dry run: nothing written. Run with --apply to save.");
    return;
  }
  const dir = path.join(os.homedir(), "Downloads", "grantscopilot-grant-regions");
  fs.mkdirSync(dir, { recursive: true });
  const backup = path.join(dir, `grant-regions-backup-${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(changes.map(({ id, from }) => ({ id, regions: from })), null, 1));
  console.log(`Backup of old regions: ${backup}`);
  let saved = 0;
  for (const change of changes) {
    const { error } = await db.from("Grant").update({ regions: change.to }).eq("id", change.id);
    if (error) console.error(change.id, error.message);
    else saved += 1;
  }
  console.log(`Saved ${saved} of ${changes.length}.`);
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
