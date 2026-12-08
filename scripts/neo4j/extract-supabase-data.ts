/**
 * Reads the rows of the GrantsCopilot Supabase database and writes them as a knowledge graph
 * to scripts/neo4j/out/data-graph.json, following ./data-ontology.ts.
 *
 *   npm run graph:extract-data                    # knowledge tables (about 85,000 rows)
 *   npm run graph:extract-data -- --include-logs  # plus logs and queues (about 75,000 more)
 *   npm run graph:load -- --graph data            # load it into Neo4j
 *
 * Read-only: it only runs SELECTs, using the service key from .env.local. The output file holds
 * real customer data, so it stays in the git-ignored out/ folder. Secret tables and columns
 * (credentials, keys, tokens, embeddings, screenshots) are never copied.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { classifyRule, sameCriterion } from "@/lib/fit-areas";
import {
  DROP_COLUMN,
  FK_PREFIX_TABLE,
  FK_RELATIONSHIPS,
  LOG_TABLE_LABELS,
  REGION_ALIASES,
  REGION_PARENTS,
  SECRET_TABLES,
  SKIP_FK,
  TABLE_LABELS,
  dataLabels,
  defaultFkType,
} from "./data-ontology";

type Primitive = string | number | boolean;
type PropValue = Primitive | Primitive[];
type Row = Record<string, unknown>;
type DataNode = { label: string; extraLabels: string[]; key: string; props: Record<string, PropValue> };
type DataRel = { type: string; fromLabel: string; fromKey: string; toLabel: string; toKey: string; props: Record<string, PropValue> };

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, "scripts/neo4j/out/data-graph.json");
const PAGE = 1000;
const MAX_TEXT = 20_000;

const envArg = process.argv.indexOf("--env");
loadEnv({ path: envArg > -1 ? process.argv[envArg + 1] : path.join(ROOT, ".env.local"), quiet: true });
const includeLogs = process.argv.includes("--include-logs");

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_KEY in .env.local.");
  process.exit(1);
}
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

const LABEL_KEYS = dataLabels();
const nodes = new Map<string, DataNode>();
const rels = new Map<string, DataRel>();

function addNode(label: string, key: string, props: Record<string, PropValue | undefined> = {}) {
  if (!(label in LABEL_KEYS)) throw new Error(`Label ${label} is not in the data ontology`);
  const id = `${label}|${key}`;
  const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Record<string, PropValue>;
  const existing = nodes.get(id);
  if (existing) Object.assign(existing.props, clean);
  else nodes.set(id, { label, extraLabels: [], key, props: { [LABEL_KEYS[label]]: key, ...clean } });
  return { label, key };
}

function addRel(type: string, from: { label: string; key: string }, to: { label: string; key: string }, props: Record<string, PropValue> = {}) {
  const id = `${type}|${from.label}|${from.key}|${to.label}|${to.key}`;
  const existing = rels.get(id);
  if (existing) {
    for (const [k, v] of Object.entries(props)) {
      const old = existing.props[k];
      existing.props[k] = Array.isArray(v) && Array.isArray(old) ? ([...new Set([...old, ...v])] as Primitive[]) : v;
    }
  } else rels.set(id, { type, fromLabel: from.label, fromKey: from.key, toLabel: to.label, toKey: to.key, props: { ...props } });
}

// ---------------------------------------------------------------------------------------------
// Turning a Postgres value into a Neo4j property. Neo4j properties are numbers, strings,
// booleans or lists of one of those; it has no nested maps, so JSON is stored as text.
// ---------------------------------------------------------------------------------------------
function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !DROP_COLUMN.test(k)).map(([k, v]) => [k, stripSecrets(v)]));
  }
  return value;
}

function toProp(value: unknown): PropValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.length > MAX_TEXT ? value.slice(0, MAX_TEXT) + "…" : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value) && value.every((v) => typeof v === "string" || typeof v === "number" || typeof v === "boolean")) {
    return value.length ? (value as Primitive[]) : undefined;
  }
  const json = JSON.stringify(stripSecrets(value));
  if (json === "{}" || json === "[]") return undefined;
  return json.length > MAX_TEXT ? json.slice(0, MAX_TEXT) + "…" : json;
}

// ---------------------------------------------------------------------------------------------
// Step 1: read every table, page by page.
// ---------------------------------------------------------------------------------------------
async function readTable(table: string): Promise<{ rows: Row[]; columns: string[] }> {
  const probe = await supabase.from(table).select("*").limit(1);
  if (probe.error) {
    console.log(`  skip ${table}: ${probe.error.message.slice(0, 80)}`);
    return { rows: [], columns: [] };
  }
  if (!probe.data?.length) return { rows: [], columns: [] };
  const columns = Object.keys(probe.data[0]).filter((c) => !DROP_COLUMN.test(c));
  const order = columns.includes("id") ? "id" : columns[0];
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns.map((c) => `"${c}"`).join(",")).order(order).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return { rows, columns };
}

const fkColumn = (col: string) => {
  const m = col.match(/^(.+?)(Id|_id)$/);
  return m ? FK_PREFIX_TABLE[m[1].toLowerCase().replace(/_/g, "")] : undefined;
};

/** A row's identity: its id, or the id-like columns joined when the table has no id. */
function rowKey(row: Row, columns: string[]): string {
  if (row.id !== undefined && row.id !== null) return String(row.id);
  const parts = columns.filter((c) => /(Id|_id)$/.test(c)).map((c) => String(row[c] ?? ""));
  if (parts.some(Boolean)) return parts.join("|");
  return crypto.createHash("sha1").update(JSON.stringify(row)).digest("hex").slice(0, 16);
}

const tableLabels: Record<string, string> = { ...TABLE_LABELS, ...(includeLogs ? LOG_TABLE_LABELS : {}) };
const loaded = new Map<string, Row[]>();
const tableStats: Array<{ name: string; rowLabel: string; rowCount: number }> = [];

async function main() {
  console.log(`Reading Supabase${includeLogs ? " (including logs and queues)" : ""}...`);
  const pendingFks: Array<{ table: string; label: string; key: string; column: string; target: string; value: string }> = [];

  for (const [table, label] of Object.entries(tableLabels)) {
    if (SECRET_TABLES.includes(table)) continue;
    const { rows, columns } = await readTable(table);
    if (!rows.length) continue;
    loaded.set(table, rows);
    tableStats.push({ name: table, rowLabel: label, rowCount: rows.length });
    console.log(`  ${table}: ${rows.length}`);
    for (const row of rows) {
      const key = rowKey(row, columns);
      const props: Record<string, PropValue | undefined> = {};
      for (const c of columns) if (c !== "id") props[c] = toProp(row[c]);
      addNode(label, key, props);
      for (const c of columns) {
        const target = fkColumn(c);
        if (target && !SKIP_FK.has(`${table}.${c}`) && typeof row[c] === "string" && row[c]) pendingFks.push({ table, label, key, column: c, target, value: row[c] as string });
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Step 2: id columns become relationships between rows.
  // -------------------------------------------------------------------------------------------
  let dangling = 0;
  for (const fk of pendingFks) {
    const targetLabel = tableLabels[fk.target];
    if (!targetLabel || !nodes.has(`${targetLabel}|${fk.value}`)) {
      dangling++;
      continue;
    }
    const named = FK_RELATIONSHIPS[`${fk.table}.${fk.column}`];
    const type = named?.type ?? defaultFkType(targetLabel);
    const row = { label: fk.label, key: fk.key };
    const target = { label: targetLabel, key: fk.value };
    if (named?.reverse) addRel(type, target, row);
    else addRel(type, row, target);
  }

  // -------------------------------------------------------------------------------------------
  // Step 3: shared value nodes. Many rows, one Region / Sector / ApplicantType / Funder node.
  // -------------------------------------------------------------------------------------------
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const valueNode = (label: string, name: unknown) => {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 120) return undefined;
    return addNode(label, norm(name), { name: name.trim() });
  };
  /** A region by its canonical name; `as` keeps the wording the row used. */
  const regionNode = (name: unknown) => {
    if (typeof name !== "string" || !name.trim()) return undefined;
    const canonical = REGION_ALIASES[norm(name)] ?? name;
    const node = valueNode("Region", canonical);
    return node && { node, props: { as: [name.trim()] } };
  };
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []);

  for (const g of loaded.get("Grant") ?? []) {
    const grant = { label: "Grant", key: String(g.id) };
    for (const r of list(g.regions)) { const n = regionNode(r); if (n) addRel("OPEN_IN", grant, n.node, n.props); }
    for (const s of list(g.sectors)) { const n = valueNode("Sector", s); if (n) addRel("TARGETS_SECTOR", grant, n); }
    for (const t of list(g.applicantTypes)) { const n = valueNode("ApplicantType", t); if (n) addRel("OPEN_TO", grant, n); }
    const funder = valueNode("Funder", g.funder);
    if (funder) addRel("OFFERED_BY", grant, funder);
  }
  for (const p of loaded.get("BusinessProfile") ?? []) {
    const profile = { label: "BusinessProfile", key: String(p.id) };
    for (const r of list(p.location)) { const n = regionNode(r); if (n) addRel("LOCATED_IN", profile, n.node, n.props); }
    for (const r of list(p.region)) { const n = regionNode(r); if (n) addRel("LOCATED_IN", profile, n.node, n.props); }
    for (const r of list(p.funderLocations)) { const n = regionNode(r); if (n) addRel("SEEKS_FUNDING_IN", profile, n.node, n.props); }
    for (const s of list(p.sector)) { const n = valueNode("Sector", s); if (n) addRel("IN_SECTOR", profile, n); }

    // Business facts: what the business says about itself, each its own node.
    list(p.eligibilityFacts).forEach((f, i) => {
      if (!f || typeof f !== "object") return;
      const fact = f as Row;
      const node = addNode("Fact", `${p.id}#${typeof fact.id === "string" ? fact.id : i}`, {
        label: toProp(fact.label),
        value: toProp(fact.value),
        category: toProp(fact.category),
        confidence: toProp(fact.confidence),
        source: toProp(fact.source),
        evidence: toProp(fact.evidence),
      });
      addRel("HAS_FACT", profile, node);
    });
  }
  // Region hierarchy, for the regions that appear in the data.
  for (const [child, parent] of Object.entries(REGION_PARENTS)) {
    const childKey = norm(child);
    if (!nodes.has(`Region|${childKey}`)) continue;
    let cur = child;
    let next: string | undefined = parent;
    while (next) {
      const a = addNode("Region", norm(cur), { name: cur });
      const b = addNode("Region", norm(next), { name: next });
      addRel("PART_OF", a, b);
      cur = next;
      next = REGION_PARENTS[next];
    }
  }

  // -------------------------------------------------------------------------------------------
  // Step 4: criteria. The AI reading of each grant lists its eligibility rules; each rule becomes
  // a Criterion node (shared when two grants use the same words), filed under a fit area by the
  // app's own classifyRule(). Score explanations are linked to the criteria they mention.
  // -------------------------------------------------------------------------------------------
  const criteriaByGrant = new Map<string, Array<{ key: string; text: string }>>();
  const KINDS: Array<[string, string]> = [["eligibility_criteria", "eligibility"], ["hard_gates", "hard_gate"], ["exclusions", "exclusion"]];
  for (const intel of loaded.get("grant_ai_intelligence") ?? []) {
    const grantId = String(intel.grant_id ?? "");
    if (!nodes.has(`Grant|${grantId}`)) continue;
    for (const [column, kind] of KINDS) {
      for (const raw of list(intel[column])) {
        if (typeof raw !== "string" || raw.trim().length < 4) continue;
        const text = raw.trim();
        const key = crypto.createHash("sha1").update(norm(text)).digest("hex").slice(0, 16);
        const area = classifyRule(text);
        const criterion = addNode("Criterion", key, { text, fitArea: area });
        addRel("HAS_CRITERION", { label: "Grant", key: grantId }, criterion, { kinds: [kind] });
        addRel("GROUPED_INTO", criterion, { label: "FitArea", key: area });
        const listForGrant = criteriaByGrant.get(grantId) ?? [];
        listForGrant.push({ key, text });
        criteriaByGrant.set(grantId, listForGrant);
      }
    }
  }
  let explained = 0;
  for (const ea of loaded.get("EligibilityAssessment") ?? []) {
    const criteria = criteriaByGrant.get(String(ea.grant_id ?? ""));
    if (!criteria) continue;
    const from = { label: "EligibilityAssessment", key: String(ea.id) };
    for (const [column, type] of [["met_criteria", "MET"], ["missing_criteria", "MISSING"]] as const) {
      for (const said of list(ea[column])) {
        if (typeof said !== "string") continue;
        for (const c of criteria) {
          if (sameCriterion(c.text, said)) {
            addRel(type, from, { label: "Criterion", key: c.key }, { said: [said.slice(0, 300)] });
            explained++;
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Step 5: write the file.
  // -------------------------------------------------------------------------------------------
  const graph = {
    repo: "grantpilot-data",
    generatedAt: new Date().toISOString(),
    commit: `supabase@${new Date().toISOString()}`,
    tables: tableStats,
    nodes: [...nodes.values()],
    relationships: [...rels.values()],
  };
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(graph));

  const count = <T,>(items: T[], key: (t: T) => string) =>
    items.reduce<Record<string, number>>((acc, t) => ((acc[key(t)] = (acc[key(t)] ?? 0) + 1), acc), {});
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)}: ${graph.nodes.length} nodes, ${graph.relationships.length} relationships.`);
  console.log("Nodes:", count(graph.nodes, (n) => n.label));
  console.log("Relationships:", count(graph.relationships, (r) => r.type));
  console.log(`${dangling} id values pointed at rows that do not exist (or tables not loaded) and were skipped; ${explained} score explanations linked to criteria.`);
}

main().catch((err) => {
  console.error("Extract failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
