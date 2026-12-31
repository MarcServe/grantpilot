---
name: grantpilot-knowledge-graph
description: Refresh, rebuild, load, check or explore the GrantsCopilot Neo4j knowledge graph, which has two layers. The code graph holds pages, API routes, functions, jobs, tables and services from this repo. The data graph holds grants, business profiles, eligibility scores, criteria, regions and funders from Supabase. Use this skill whenever the user asks to update, sync, reload or re-run the graph or Neo4j, regenerate the Bloom perspective, check what's in Neo4j, or fix graph errors such as "Missing script graph:extract", "Missing NEO4J_*", "Another load is running", an empty graph or an empty "In Neo4j now" result. Also use it when they want Cypher to explore the graph or explain a match, even if they don't say "knowledge graph".
---

# GrantsCopilot knowledge graph

The repo can mirror itself into Neo4j as one graph with two layers. Every node carries a `repo` tag, so each layer can be refreshed on its own:

| Layer | Tag (`n.repo`) | Built from | About |
|---|---|---|---|
| Code | `grantpilot` | Source under `app/`, `lib/`, `components/`, `inngest/`, plus `vercel.json`, migrations and Prisma | 2,500 nodes |
| Data | `grantpilot-data` | Rows in Supabase, read-only | 98,500 nodes |

The scripts live in `scripts/neo4j/`. The full explainer, ontology and tested Cypher are in `docs/knowledge-graph.md`. Read that doc when the user wants queries or explanations; this skill covers running and fixing the pipeline.

The user is learning graphs. When you report results, say briefly what the numbers mean, not just the commands.

## 1. Pick the folder

Run every command from a checkout that *has* `scripts/neo4j/` and a `.env.local` with the Neo4j settings.

- **Until the knowledge-graph PR is merged into `versiontwo`**, the scripts exist only on branch `feat/knowledge-graph`, checked out at `/Users/mike/grantpilot-kg`. That worktree's `.env.local` is a symlink to `/Users/mike/grantpilot/.env.local`.
- **After it's merged and pulled**, the main checkout `/Users/mike/grantpilot` works directly.

Check with `ls scripts/neo4j` before running anything. `npm error Missing script: "graph:extract"` always means the wrong folder.

Don't switch branches or stash in `/Users/mike/grantpilot`: other sessions may have uncommitted work there.

## 2. Refresh

Code layer:
```bash
npm run graph:extract && npm run graph:load
```
Data layer (after the code layer, because data links to its `FitArea` and `Table` nodes):
```bash
npm run graph:extract-data && npm run graph:load -- --graph data
```
Bloom perspective (only after the schema changed, for example new tables, labels or columns):
```bash
npm run graph:perspective
```

Rules, with the reasons:

- **Run loads one at a time, in one terminal.** Each load deletes the nodes it didn't write itself (its stale-cleanup step). Two overlapping loads of one layer once deleted each other's data. A `LoadLock` node now refuses a second load, but don't start parallel runs or run in the background and the foreground together.
- **Extract before load.** The loader reads `scripts/neo4j/out/*-graph.json`, so loading without extracting just reloads the old snapshot.
- **The data extract is read-only.** It only runs `SELECT`s with the service key. Never add writes to Supabase in these scripts.
- **Logs and queues are opt-in** (`graph:extract-data -- --include-logs`). They add about 75,000 nodes, and the instance is AuraDB Free (200k nodes, 400k relationships). Check the limits before suggesting it.
- **Never print, echo or ask for `NEO4J_PASSWORD`** or any other secret, and never paste `.env.local` contents. Check variables by name only. If something is missing, tell the user which variable names to add and wait for them.

## 3. Read the output

A healthy load ends with:
```
Removed N stale nodes and M stale relationships.
In Neo4j now: { <every label with a count> }
Loaded <tag> (<commit or supabase@time>).
```

- **`Removed 0 …`** means nothing in the source was deleted since the last run.
- **A small non-zero number is normal for data.** Background jobs re-read funder pages, so criteria get reworded. A criterion's key comes from its text, so reworded rules become new nodes and the old ones are removed.
- **`In Neo4j now: {}`** means the layer is empty. Re-run that layer once and on its own (see troubleshooting).
- **Counts should be stable between runs.** Loading twice must not double anything, because `MERGE` matches on each label's key (a file's `path`, a row's `id`, a criterion's text hash).

To check the database directly, from the same folder, use a throwaway script in `scripts/neo4j/out/` (git-ignored):
```cypher
MATCH (n) WHERE n.repo IS NOT NULL RETURN n.repo, n.runId, count(*)
```
A healthy layer has exactly one `runId`.

## 4. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Missing script: "graph:…"` | Run in a checkout without the scripts | `cd /Users/mike/grantpilot-kg`, or merge the PR first |
| `Missing in …/.env.local: NEO4J_URI…` | That folder has no `.env.local`, or the names are wrong | Pass `-- --env /Users/mike/grantpilot/.env.local`, or create the symlink `ln -s /Users/mike/grantpilot/.env.local .env.local` |
| `Another load of … is running` | A load is in progress, or one crashed in the last 30 minutes | Wait for it to finish. A crashed run's lock expires after 30 minutes |
| `Only X of Y nodes carry this run's id … Skipping cleanup` | Something changed the nodes during the load | Re-run once, alone |
| `In Neo4j now: {}` | Overlapping loads (before the lock), or a manual delete | Re-run that layer once, alone, and the data comes back |
| Authentication error | Wrong username: the Aura login email isn't the database user | For this instance the username and database are both `af74d978`. Check the Aura credentials file |
| `skip ExpertGrantReview: Could not find the table` | The migration isn't applied in production | Harmless, nothing to load |
| `DeprecationWarning: module.register()` | `tsx` on a newer Node | Harmless |

## 5. Exploring and explaining

Point the user at Neo4j Browser (Aura → Instance01 → **Query**) or Bloom with the perspective `docs/neo4j/grantscopilot-business.bloom-perspective`. Good starting queries (all in `docs/knowledge-graph.md`, all tested):

- **The ontology:** `MATCH (a:Concept)-[r]->(b:Concept) RETURN a, r, b`
- **Why a business scored what it did:** the `EligibilityAssessment -[:MET|MISSING]-> Criterion -[:GROUPED_INTO]-> FitArea` path query in section 5 of the doc.
- **Which jobs write which tables:** the `BackgroundJob -[:INVOKES|DEFINES|CALLS*0..5]-> () -[:WRITES_TABLE]-> Table` query.

When explaining a picture, name the three layers: code (File, Function, BackgroundJob), database (Table), and meaning (Concept). Then read the arrows as sentences, such as "this grant is OPEN_IN the United Kingdom".

## 6. Safety

The data layer holds real customer profiles, unmasked by the user's choice. Treat the Neo4j instance like the production database:

- Don't share query results containing business names or contacts outside the conversation.
- Never commit `scripts/neo4j/out/`.
- Secret tables (`PortalCredential`, `vault`, `ai_provider_settings`, `worker_settings`) and secret-looking columns are excluded by `data-ontology.ts`. Keep it that way when changing the extractor.
