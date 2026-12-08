/**
 * Loads scripts/neo4j/out/repo-graph.json (made by extract-repo-graph.ts) into Neo4j.
 *
 *   npm run graph:load                       # reads NEO4J_* from .env.local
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
import { EXTRA_LABELS, NODE_LABELS, RELATIONSHIP_TYPES, type NodeLabel } from "./ontology";
import type { GraphNode, GraphRel } from "./extract-repo-graph";

const REPO = "grantpilot";
const BATCH = 500;
const IN_FILE = path.join(process.cwd(), "scripts/neo4j/out/repo-graph.json");

const envArg = process.argv.indexOf("--env");
const envPath = envArg > -1 ? process.argv[envArg + 1] : path.join(process.cwd(), ".env.local");
loadEnv({ path: envPath, quiet: true });

const missing = ["NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD"].filter((k) => !process.env[k]?.trim());
if (missing.length) {
  console.error(`Missing in ${envPath}: ${missing.join(", ")}. Add them, then run this again.`);
  process.exit(1);
}
if (!fs.existsSync(IN_FILE)) {
  console.error(`No ${path.relative(process.cwd(), IN_FILE)}. Run "npm run graph:extract" first.`);
  process.exit(1);
}

const graph = JSON.parse(fs.readFileSync(IN_FILE, "utf8")) as {
  commit: string;
  generatedAt: string;
  nodes: GraphNode[];
  relationships: GraphRel[];
};

/** Labels and types cannot be query parameters in Cypher, so they are checked against the ontology first. */
const safeLabel = (l: string) => {
  if (!(l in NODE_LABELS) && !(l in EXTRA_LABELS)) throw new Error(`Unknown label ${l}`);
  return "`" + l + "`";
};
const safeType = (t: string) => {
  if (!(t in RELATIONSHIP_TYPES)) throw new Error(`Unknown relationship type ${t}`);
  return "`" + t + "`";
};
const keyOf = (l: NodeLabel) => NODE_LABELS[l].key;

function groupBy<T>(items: T[], key: (t: T) => string) {
  const out = new Map<string, T[]>();
  for (const it of items) out.set(key(it), [...(out.get(key(it)) ?? []), it]);
  return out;
}
const chunks = <T,>(items: T[]) => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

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

    // 1. Constraints: one node per key, and an index that makes MERGE fast.
    for (const [label, spec] of Object.entries(NODE_LABELS)) {
      await run(`CREATE CONSTRAINT ${label.toLowerCase()}_${spec.key} IF NOT EXISTS FOR (n:${safeLabel(label)}) REQUIRE n.${spec.key} IS UNIQUE`);
    }

    // 2. Nodes, one batch per label combination.
    for (const [combo, group] of groupBy(graph.nodes, (n) => [n.label, ...n.extraLabels.sort()].join(":"))) {
      const [label, ...extra] = combo.split(":") as [NodeLabel, ...string[]];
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
      const [type, fromLabel, toLabel] = combo.split("|") as [string, NodeLabel, NodeLabel];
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

    // 4. Remove what an older run wrote but this one did not (deleted files, renamed functions...).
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
    console.log(`Loaded commit ${graph.commit}. Open Neo4j Browser and try: MATCH (n:Concept)-[r]->(m:Concept) RETURN n, r, m`);
  } finally {
    await driver.close();
  }
}

main().catch((err) => {
  // Driver errors can echo the URI but never the password; print the message only.
  console.error("Load failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
