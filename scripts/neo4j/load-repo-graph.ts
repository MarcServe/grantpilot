/**
 * Loads a graph made by the extractors into Neo4j:
 *   out/repo-graph.json  (extract-repo-graph.ts, the code)       npm run graph:load
 *   out/data-graph.json  (extract-supabase-data.ts, the rows)    npm run graph:load -- --graph data
 * Load the code graph first: the data graph links to its FitArea and Table nodes.
 *
 *   npm run graph:load -- --env ../other/.env.local
 *
 * Needs NEO4J_URI, NEO4J_USERNAME and NEO4J_PASSWORD (and optionally NEO4J_DATABASE).
 * Their values are never printed.
 *
 * Safe to re-run: every node and relationship is written with MERGE (find it, or create it if
 * it is missing), and at the end anything from an older run that the code no longer has is
 * deleted. Only nodes tagged repo = "grantpilot" are touched, so other data in the same
 * database is left alone.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import neo4j from "neo4j-driver";
import { EXTRA_LABELS, NODE_LABELS, RELATIONSHIP_TYPES } from "./ontology";
import { dataLabels, dataRelTypes } from "./data-ontology";

type Primitive = string | number | boolean;
type PropValue = Primitive | Primitive[];
type GraphNode = { label: string; extraLabels: string[]; key: string; props: Record<string, PropValue> };
type GraphRel = { type: string; fromLabel: string; fromKey: string; toLabel: string; toKey: string; props: Record<string, PropValue> };

const BATCH = 500;
const graphArg = process.argv.indexOf("--graph");
const which = graphArg > -1 ? process.argv[graphArg + 1] : "repo";
if (which !== "repo" && which !== "data") {
  console.error('--graph must be "repo" or "data".');
  process.exit(1);
}
const IN_FILE = path.join(process.cwd(), `scripts/neo4j/out/${which}-graph.json`);

const envArg = process.argv.indexOf("--env");
const envPath = envArg > -1 ? process.argv[envArg + 1] : path.join(process.cwd(), ".env.local");
loadEnv({ path: envPath, quiet: true });

const missing = ["NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD"].filter((k) => !process.env[k]?.trim());
if (missing.length) {
  console.error(`Missing in ${envPath}: ${missing.join(", ")}. Add them, then run this again.`);
  process.exit(1);
}
if (!fs.existsSync(IN_FILE)) {
  console.error(`No ${path.relative(process.cwd(), IN_FILE)}. Run "npm run ${which === "data" ? "graph:extract-data" : "graph:extract"}" first.`);
  process.exit(1);
}

const graph = JSON.parse(fs.readFileSync(IN_FILE, "utf8")) as {
  repo?: string;
  commit: string;
  generatedAt: string;
  tables?: Array<{ name: string; rowLabel: string; rowCount: number }>;
  nodes: GraphNode[];
  relationships: GraphRel[];
};
/** Every node a run writes is tagged with this, so re-runs only ever clean up their own nodes. */
const REPO = graph.repo ?? "grantpilot";

/** The key property of every label in either ontology. */
const LABEL_KEYS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(NODE_LABELS).map(([l, s]) => [l, s.key])),
  ...dataLabels(),
};
const REL_TYPES = new Set([...Object.keys(RELATIONSHIP_TYPES), ...dataRelTypes()]);

/** Labels and types cannot be query parameters in Cypher, so they are checked against the ontology first. */
const safeLabel = (l: string) => {
  if (!(l in LABEL_KEYS) && !(l in EXTRA_LABELS)) throw new Error(`Unknown label ${l}`);
  return "`" + l + "`";
};
const safeType = (t: string) => {
  if (!REL_TYPES.has(t)) throw new Error(`Unknown relationship type ${t}`);
  return "`" + t + "`";
};
const keyOf = (l: string) => LABEL_KEYS[l];

function groupBy<T>(items: T[], key: (t: T) => string) {
  const out = new Map<string, T[]>();
  for (const it of items) out.set(key(it), [...(out.get(key(it)) ?? []), it]);
  return out;
}
const chunks = <T,>(items: T[]) => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

let lockTaken: { repo: string; runId: string } | undefined;

async function main() {
  const driver = neo4j.driver(
    process.env.NEO4J_URI!.trim(),
    neo4j.auth.basic(process.env.NEO4J_USERNAME!.trim(), process.env.NEO4J_PASSWORD!.trim())
  );
  const database = process.env.NEO4J_DATABASE?.trim() || undefined;
  try {
    await driver.verifyConnectivity();
    console.log(`Connected to Neo4j${database ? ` (database ${database})` : ""}.`);
    const runId = `${graph.commit}@${graph.generatedAt}`;
    const run = (query: string, params: Record<string, unknown> = {}) => driver.executeQuery(query, params, { database });

    // 0. A lock, so two loads of the same graph can never run at once. Each load deletes what it
    //    did not write itself, so two overlapping loads would delete each other's nodes.
    //    CREATE (not MERGE) plus a uniqueness constraint makes taking the lock atomic.
    await run(`CREATE CONSTRAINT loadlock_for IF NOT EXISTS FOR (l:LoadLock) REQUIRE l.for IS UNIQUE`);
    await run(`MATCH (l:LoadLock {for: $repo}) WHERE l.startedAt < datetime() - duration('PT30M') DELETE l`, { repo: REPO });
    try {
      await run(`CREATE (:LoadLock {for: $repo, runId: $runId, startedAt: datetime()})`, { repo: REPO, runId });
    } catch {
      const held = await run(`MATCH (l:LoadLock {for: $repo}) RETURN toString(l.startedAt) AS at`, { repo: REPO });
      console.error(`Another load of ${REPO} is running (started ${held.records[0]?.get("at") ?? "recently"}). Wait for it to finish, then run this again.`);
      process.exitCode = 1;
      return;
    }
    lockTaken = { repo: REPO, runId };

    // 1. Constraints: one node per key, and an index that makes MERGE fast.
    for (const label of new Set(graph.nodes.map((n) => n.label))) {
      const key = keyOf(label);
      await run(`CREATE CONSTRAINT ${label.toLowerCase()}_${key} IF NOT EXISTS FOR (n:${safeLabel(label)}) REQUIRE n.${key} IS UNIQUE`);
    }

    // 2. Nodes, one batch per label combination.
    for (const [combo, group] of groupBy(graph.nodes, (n) => [n.label, ...n.extraLabels.sort()].join(":"))) {
      const [label, ...extra] = combo.split(":");
      const setExtra = extra.length ? `SET n:${extra.map(safeLabel).join(":")}` : "";
      for (const rows of chunks(group.map((n) => ({ key: n.key, props: n.props })))) {
        await run(
          `UNWIND $rows AS row
           MERGE (n:${safeLabel(label)} {${keyOf(label)}: row.key})
           SET n += row.props, n.repo = $repo, n.runId = $runId
           ${setExtra}`,
          { rows, repo: REPO, runId }
        );
      }
      console.log(`  ${combo}: ${group.length}`);
    }

    // 3. Relationships, one batch per (type, start label, end label).
    for (const [combo, group] of groupBy(graph.relationships, (r) => `${r.type}|${r.fromLabel}|${r.toLabel}`)) {
      const [type, fromLabel, toLabel] = combo.split("|");
      for (const rows of chunks(group.map((r) => ({ from: r.fromKey, to: r.toKey, props: r.props })))) {
        await run(
          `UNWIND $rows AS row
           MATCH (a:${safeLabel(fromLabel)} {${keyOf(fromLabel)}: row.from})
           MATCH (b:${safeLabel(toLabel)} {${keyOf(toLabel)}: row.to})
           MERGE (a)-[r:${safeType(type)}]->(b)
           SET r += row.props, r.runId = $runId`,
          { rows, runId }
        );
      }
    }
    console.log(`  ${graph.relationships.length} relationships`);

    // The bridge between the layers: each Table node learns which label its rows carry.
    if (graph.tables?.length) {
      await run(`UNWIND $tables AS t MATCH (n:Table {name: t.name}) SET n.rowLabel = t.rowLabel, n.rowCount = t.rowCount`, { tables: graph.tables });
    }

    // 4. Remove what an older run wrote but this one did not (deleted files, renamed functions...).
    //    Safety check first: if fewer nodes carry this run's id than it wrote, something else
    //    changed them, and cleaning up now could delete good data.
    const mine = await run(`MATCH (n {repo: $repo, runId: $runId}) RETURN count(n) AS n`, { repo: REPO, runId });
    const mineCount = Number(mine.records[0].get("n"));
    if (mineCount < graph.nodes.length) {
      console.error(`Only ${mineCount} of ${graph.nodes.length} nodes carry this run's id, so another process changed them. Skipping cleanup; run the load again.`);
      process.exitCode = 1;
      return;
    }
    const staleRels = await run(
      `MATCH (a {repo: $repo})-[r]->() WHERE r.runId IS NOT NULL AND r.runId <> $runId DELETE r RETURN count(r) AS n`,
      { repo: REPO, runId }
    );
    const staleNodes = await run(
      `MATCH (n {repo: $repo}) WHERE n.runId <> $runId DETACH DELETE n RETURN count(n) AS n`,
      { repo: REPO, runId }
    );
    console.log(`Removed ${staleNodes.records[0].get("n")} stale nodes and ${staleRels.records[0].get("n")} stale relationships.`);

    // 5. What is in the database now.
    const summary = await run(
      `MATCH (n {repo: $repo}) UNWIND labels(n) AS label RETURN label, count(*) AS n ORDER BY n DESC`,
      { repo: REPO }
    );
    console.log("In Neo4j now:", Object.fromEntries(summary.records.map((r) => [r.get("label"), r.get("n").toNumber?.() ?? r.get("n")])));
    console.log(`Loaded ${REPO} (${graph.commit}).`);
  } finally {
    if (lockTaken) {
      await driver.executeQuery(`MATCH (l:LoadLock {for: $repo, runId: $runId}) DELETE l`, lockTaken, { database }).catch(() => undefined);
    }
    await driver.close();
  }
}

main().catch((err) => {
  // Driver errors can echo the URI but never the password; print the message only.
  console.error("Load failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
