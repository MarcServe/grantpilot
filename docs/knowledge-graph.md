# A knowledge graph of the GrantsCopilot codebase

This repo can describe itself as a graph in Neo4j: every page, API route, function, background job, database table and outside service, and how they connect. This doc explains the ideas behind it, how it is built, the queries to explore it, and how the same ideas apply to GrantsCopilot's own grant matching.

```bash
npm run graph:extract    # read the code, write scripts/neo4j/out/repo-graph.json
npm run graph:load       # load that JSON into Neo4j (needs NEO4J_* in .env.local)
```

## 1. The basic ideas

A **graph database** stores things and the connections between them as first-class data. It doesn't keep rows in tables and join them at query time.

| Term | What it is | Example here |
|---|---|---|
| **Node** | One thing. | The file `lib/fit-areas.ts`; the table `Grant`; the job `eligibility-refresh`. |
| **Label** | The kind of thing a node is. A node can have several. | `:File`, `:Function`, `:Table`. A page is `:File:Page`. A React component is `:Function:Component`. |
| **Relationship** | A directed, named connection between two nodes. | `(GET handler)-[:CALLS]->(enqueueEligibilityRefreshes)` |
| **Relationship type** | The kind of connection. Each relationship has exactly one. | `IMPORTS`, `CALLS`, `WRITES_TABLE`, `TRIGGERS` |
| **Property** | A key/value fact stored on a node or relationship. | `route: "/grants/[id]"` on a page; `ops: ["upsert"]` on a `WRITES_TABLE` relationship. |

In a relational database, "which background jobs eventually write to the `EligibilityAssessment` table?" needs a recursive join across several tables. In a graph, you write it as a path pattern and the database follows the links.

## 2. The ontology (the schema)

An **ontology** is the agreed vocabulary of a domain. It names the kinds of things that exist, the kinds of relationships allowed between them, and the facts each one carries. Neo4j doesn't enforce a schema by default, so the ontology lives in code: [`scripts/neo4j/ontology.ts`](../scripts/neo4j/ontology.ts). The extractor only produces what it declares, and the loader rejects anything else.

The graph has two layers, which mirrors a classic ontology split:

* **The code layer (instance data; in ontology language, the "ABox").** The extractor reads these facts from the source.
* **The domain layer (concepts; the "TBox").** The business ideas the code exists to serve, written by hand, because a parser can't read what a product means.

### Code layer

| Label | Key | Read from | Main properties |
|---|---|---|---|
| `File` (+`Page`, `ApiRoute`, `Layout`) | `path` | `app/`, `lib/`, `components/`, `inngest/`, `middleware.ts` | `layer`, `lines`, `isClient`, `route`, `methods` |
| `Function` (+`Component`) | `id` = `path#name` | Top-level functions and arrow-function constants | `name`, `file`, `exported`, `isAsync`, `line` |
| `BackgroundJob` | `id` = `inngest:<id>` or `vercel:<path>` | `inngest.createFunction(...)` and `vercel.json` crons | `kind`, `trigger`, `schedule` |
| `Event` | `name` | Inngest event names | |
| `Table` | `name` | `supabase/migrations/*.sql`, `prisma/schema.prisma`, `.from("…")` in code | `columns`, `inMigrations`, `inPrisma`, `usedInCode`, `createdIn` |
| `Migration` | `name` | `supabase/migrations/` | `number` |
| `ExternalService` | `name` | Package imports, API hosts in URLs, env var names | `kind` (ai, payments, email, public-data…) |

| Relationship | Meaning |
|---|---|
| `(File)-[:IMPORTS]->(File)` | One file imports another from this repo |
| `(File)-[:DEFINES]->(Function or BackgroundJob)` | Where code lives |
| `(Function)-[:CALLS]->(Function)` | A call, followed through imports and re-exports |
| `(Function)-[:RENDERS]->(Component)` | JSX: `<GrantCard />` |
| `(Function)-[:FETCHES]->(ApiRoute)` | `fetch("/api/…")` from the browser into the app's own API |
| `(…)-[:READS_TABLE / :WRITES_TABLE]->(Table)` | `supabase.from("Grant").select()` / `.insert/.upsert/.update/.delete()`. `ops` and `count` sit on the relationship |
| `(Table)-[:REFERENCES]->(Table)` | Foreign keys, with the `columns` involved |
| `(Migration)-[:CREATES_TABLE / :ALTERS_TABLE]->(Table)` | Schema history |
| `(…)-[:SENDS_EVENT]->(Event)-[:TRIGGERS]->(BackgroundJob)` | How work moves into the background with Inngest |
| `(BackgroundJob)-[:INVOKES]->(ApiRoute)` | A Vercel cron calling its route |
| `(…)-[:USES_SERVICE]->(ExternalService)` | `via` says how we know: `import`, `url` or `env` |

### Domain layer

`Concept` nodes are Organisation, BusinessProfile, Grant, Funder, Criterion, FitArea, EligibilityAssessment, Application, Document and Notification. They're connected like this:

```
(Organisation)-[:HAS_PROFILE]->(BusinessProfile)
(Grant)-[:OFFERED_BY]->(Funder)
(Grant)-[:HAS_CRITERION]->(Criterion)-[:GROUPED_INTO]->(FitArea)
(Criterion)-[:CHECKED_AGAINST]->(BusinessProfile)
(EligibilityAssessment)-[:ASSESSES]->(Grant)
(EligibilityAssessment)-[:FOR_PROFILE]->(BusinessProfile)
(Organisation)-[:SUBMITS]->(Application)-[:APPLIES_TO]->(Grant)
(Application)-[:ATTACHES]->(Document)
(Notification)-[:NOTIFIES_ABOUT]->(Grant)
```

Bridges between the two layers:

* `(Concept)-[:STORED_IN]->(Table)`: where a concept's data lives.
* `(File)-[:IMPLEMENTS_CONCEPT]->(Concept)`: which code builds it. This is a heuristic. The `evidence` property says whether the match came from the file name or from the file writing the concept's main table.
* `(FitArea {id: "G04"})-[:INSTANCE_OF]->(Concept {name: "FitArea"})`: the twelve fit areas from `lib/fit-areas.ts`, each `IN_GROUP` company, money or application, with the evidence a funder will ask for in `proof`.
* `(Function)-[:CHECKS_AREA]->(FitArea)`: code that refers to an area by its id.

### Why this design

* **It's small enough to explain in a minute**: ten labels, about thirty relationship types.
* **Keys are natural and stable.** A file's key is its path and a function's is `path#name`, so re-running gives the same node, and `MERGE` can find it.
* **Facts about a connection go on the relationship**, such as `ops: ["upsert"]` on `WRITES_TABLE`. They don't need a separate node.
* **Extra labels are used for subtypes** (`File:Page`, `Function:Component`). A page is still a file, so "all files" queries keep working.
* **The domain layer is separate from the code layer.** The code changes every day, but "a grant has criteria" doesn't. Keeping them apart is what makes an ontology reusable.

## 3. How the graph is built

**Extract** ([`scripts/neo4j/extract-repo-graph.ts`](../scripts/neo4j/extract-repo-graph.ts)). This step parses the TypeScript with [ts-morph](https://ts-morph.com) (a wrapper round the TypeScript compiler), so it reads the syntax tree and doesn't need to grep text. It runs no code and touches no database.

1. Lists the files and classifies them. `app/**/page.tsx` becomes a `Page` with its route (route groups such as `(dashboard)` are dropped), and `app/**/route.ts` becomes an `ApiRoute` with its exported HTTP methods.
2. Resolves every import (`@/lib/x`, `./y`, re-exports), so a name used in one file can be traced to where it's defined.
3. Finds the code units: top-level functions, arrow constants and `inngest.createFunction(...)` jobs. Everything nested inside a unit is credited to that unit.
4. Walks every call, JSX tag, string and `process.env` read:
   * `x.from("Table")` followed by `.select/.insert/.upsert/.update/.delete` gives `READS_TABLE` or `WRITES_TABLE` (storage buckets are skipped)
   * `inngest.send({ name })` and event objects `{ name: "a/b", data }` give `SENDS_EVENT`
   * `fetch("/api/grants/${id}")` is matched against the route patterns and gives `FETCHES`
   * imported or local function calls give `CALLS`, and `<Component />` gives `RENDERS`
   * service packages, API hosts and env var prefixes give `USES_SERVICE`
5. Reads `vercel.json` crons.
6. Reads tables, columns and foreign keys from the SQL migrations (including `DO $$ … $$` blocks), plus model names from `prisma/schema.prisma`.
7. Adds the domain layer and reads the fit areas from `lib/fit-areas.ts` itself.
8. Writes `scripts/neo4j/out/repo-graph.json` (git-ignored).

**Load** ([`scripts/neo4j/load-repo-graph.ts`](../scripts/neo4j/load-repo-graph.ts)) uses the official `neo4j-driver`:

```cypher
// 1. One node per key. This also creates the index that makes MERGE fast.
CREATE CONSTRAINT file_path IF NOT EXISTS FOR (n:File) REQUIRE n.path IS UNIQUE;

// 2. Nodes in batches of 500. UNWIND turns a list parameter into rows.
UNWIND $rows AS row
MERGE (n:File {path: row.key})        // find it, or create it if missing
SET n += row.props, n.repo = 'grantpilot', n.runId = $runId
SET n:Page;                           // extra label, for the Page batch

// 3. Relationships: find both ends, then MERGE the link between them.
UNWIND $rows AS row
MATCH (a:Function {id: row.from})
MATCH (b:Table {name: row.to})
MERGE (a)-[r:WRITES_TABLE]->(b)
SET r += row.props, r.runId = $runId;

// 4. Anything an older run wrote that this run didn't (a deleted file) is removed.
MATCH (n {repo: 'grantpilot'}) WHERE n.runId <> $runId DETACH DELETE n;
```

`MERGE` is what makes re-running safe. `CREATE` always adds a new node, but `MERGE` first looks for one matching the pattern and creates it only if there isn't one. Labels and relationship types can't be query parameters in Cypher, so the loader checks each one against the ontology before putting it into the query text. Values always go in as `$parameters`.

Connection settings come from `.env.local`: `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, and optionally `NEO4J_DATABASE`. The script never prints them.

### Known limits (good to say out loud in an interview)

* Calls are resolved by name through imports, without the type checker. Calls made through object methods or callbacks passed around at runtime are missed, and so is a table name held in a variable.
* `IMPLEMENTS_CONCEPT` is a heuristic based on file names and table writes. Treat it as a map, not a proof.
* `grantpilot-worker/` (the Playwright worker) isn't included yet. It talks to the app through the `cu_sessions` table, which is in the graph.

## 4. Cypher you can run

Cypher describes the pattern you want as ASCII art: `(node)` in brackets, `-[:REL]->` for a relationship, and `{key: value}` to filter. `MATCH` finds the pattern, `WHERE` filters it and `RETURN` says what to show. If you `RETURN` nodes and relationships, Neo4j Browser draws them. If you return properties, it shows a table.

**The shape of the whole graph** (Neo4j derives this from the data):
```cypher
CALL db.schema.visualization()
```

**The domain ontology on its own:**
```cypher
MATCH (a:Concept)-[r]->(b:Concept) RETURN a, r, b
```

**Where each concept's data lives:**
```cypher
MATCH (c:Concept)-[:STORED_IN]->(t:Table) RETURN c, t
```

**What happens when a grant is matched to a business.** The path from the nightly Vercel cron, through the Inngest event, to the rows that hold match scores:
```cypher
MATCH p = (:BackgroundJob {id: 'vercel:/api/cron/eligibility-refresh'})
          -[:INVOKES|DEFINES|CALLS|SENDS_EVENT|TRIGGERS*1..7]->(x)
          -[:WRITES_TABLE]->(:Table {name: 'EligibilityAssessment'})
RETURN p LIMIT 10
```
The same thing as a table: which code writes match results, and what triggers it:
```cypher
MATCH (w)-[r:WRITES_TABLE]->(:Table {name: 'EligibilityAssessment'})
OPTIONAL MATCH (e:Event)-[:TRIGGERS]->(j:BackgroundJob)-[:CALLS*0..4]->(w)
RETURN coalesce(w.id, w.path) AS writer, r.ops AS ops, collect(DISTINCT j.id) AS jobs, collect(DISTINCT e.name) AS events
```

**Which jobs write to which tables** (directly or up to four calls deep):
```cypher
MATCH (j:BackgroundJob)-[:INVOKES|DEFINES|CALLS*0..5]->(f)-[:WRITES_TABLE]->(t:Table)
RETURN j.id AS job, j.schedule AS schedule, collect(DISTINCT t.name) AS tables
ORDER BY size(tables) DESC
```

**The path from a page to the database.** The shortest chain of renders, fetches and calls from the grant page to each table it reaches:
```cypher
MATCH (p:Page {route: '/grants/[id]'}), (t:Table)
MATCH path = shortestPath((p)-[:DEFINES|RENDERS|CALLS|FETCHES|READS_TABLE|WRITES_TABLE*..10]->(t))
RETURN path LIMIT 15
```

**Everything that touches OpenAI.** First the direct users, then the jobs and API routes that reach them:
```cypher
MATCH (x)-[u:USES_SERVICE]->(:ExternalService {name: 'OpenAI'})
RETURN coalesce(x.id, x.path) AS code, u.via AS how
```
```cypher
MATCH (:ExternalService {name: 'OpenAI'})<-[:USES_SERVICE]-(ai:Function)
MATCH (entry)-[:CALLS*1..4]->(ai)
WHERE entry:BackgroundJob OR (entry:Function AND entry.file STARTS WITH 'app/api/')
RETURN DISTINCT coalesce(entry.id, entry.path) AS entryPoint, collect(DISTINCT ai.name) AS aiFunctions
```

**How background work flows:**
```cypher
MATCH (sender)-[:SENDS_EVENT]->(e:Event)-[:TRIGGERS]->(job:BackgroundJob)
RETURN sender, e, job
```

**All schedules in one place:**
```cypher
MATCH (j:BackgroundJob) WHERE j.trigger = 'cron'
RETURN j.kind, j.id, j.schedule ORDER BY j.kind, j.schedule
```

**The fit matrix and the code that reads each area:**
```cypher
MATCH (a:FitArea)-[:IN_GROUP]->(g:FitAreaGroup)
OPTIONAL MATCH (code)-[:CHECKS_AREA]->(a)
RETURN g.name AS grp, a.id, a.name, a.proof, collect(coalesce(code.id, code.path)) AS code
ORDER BY a.id
```

**The data model** (foreign keys):
```cypher
MATCH (a:Table)-[r:REFERENCES]->(b:Table) RETURN a, r, b
```

**Impact analysis: which pages could change if `lib/fit-areas.ts` changes:**
```cypher
MATCH (p:Page)-[:IMPORTS*1..5]->(:File {path: 'lib/fit-areas.ts'})
RETURN DISTINCT p.route ORDER BY p.route
```

**Hub functions** (the most called, so the riskiest to change):
```cypher
MATCH (f:Function)<-[c:CALLS]-()
RETURN f.id, count(c) AS callers ORDER BY callers DESC LIMIT 15
```

**Schema drift** (tables used in code but never created by a migration, and the reverse):
```cypher
MATCH (t:Table) WHERE t.usedInCode AND NOT t.inMigrations RETURN 'code only' AS issue, t.name
UNION
MATCH (t:Table) WHERE t.inMigrations AND NOT t.usedInCode RETURN 'migration only' AS issue, t.name
```

### Opening it

In the Aura console, open your instance. Then:

* **Query** (Neo4j Browser) runs the Cypher above. Click a node to see its properties, and double-click it to expand its neighbours.
* **Explore** (Bloom) lets you browse without Cypher. Type something like `Concept` or `Table Grant` in the search bar.

## 5. Interview talking points

**What I built.** I built a repeatable pipeline that turns the GrantsCopilot codebase into a knowledge graph. It has a hand-written ontology, a static-analysis extractor using the TypeScript compiler API, and an idempotent loader built on `MERGE`. The graph answers architecture questions that would otherwise mean reading hundreds of files. For example, which jobs write match scores, the path from a page to the database, or everything that reaches OpenAI.

**Ontology and knowledge graph.** The ontology is the schema, meaning the kinds of things and relationships (TBox). The knowledge graph is the ontology plus the facts that fill it in (ABox). Here the ontology is ten labels and about thirty relationship types. The facts are the roughly 1,800 functions, 470 files and 47 tables. Keeping a separate hand-written domain layer (Grant, Criterion, BusinessProfile) and linking code to it is what turns a dependency graph into a *knowledge* graph: it records what the code is *for*.

**How this maps onto GrantsCopilot's own matching.** Grant matching is a graph problem at heart:

```
(Grant)-[:HAS_CRITERION]->(Criterion)-[:GROUPED_INTO]->(FitArea)
(BusinessProfile)-[:HAS_FACT]->(Fact)-[:SATISFIES | :FAILS]->(Criterion)
(EligibilityAssessment) = a summary of those paths for one profile and one grant
```

Today the app stores this relationally and scores it with rules, embeddings and LLM calls. Criteria are kept per grant, eligibility facts are a list on the profile, and the outcome is an `EligibilityAssessment` row with `met_criteria` and `missing_criteria` lists. A graph model would add three things:

* **Explainability as paths.** "Why 82%?" becomes the set of `SATISFIES` and `FAILS` paths. That's the "Why you scored X%" view, read straight from the data.
* **Reuse.** "Must be a UK-registered SME" is one shared `Criterion` node across hundreds of grants. Settle it once per business, and every grant that has it updates.
* **Ontologies for location and sector.** A hierarchy such as `London -PART_OF-> England -PART_OF-> United Kingdom` makes "grant open to the UK" match a London business by traversal. Without it, the code has to compare strings. That's the class of bug fixed in "Stop tagging US grants as England". The same applies to SIC sector codes and company size bands.

**Where AI fits.** An LLM is good at reading a funder's page and *proposing* criteria and facts. A graph is good at *keeping* them consistent, connected and explainable. Together they make GraphRAG: retrieve the relevant subgraph (grant, criteria, the profile's facts) and give it to the model as grounded context.

**Trade-offs to mention.** A graph doesn't replace Postgres for transactions. Here it's a read model rebuilt from source, so it can't drift silently: re-run the extractor and it matches the code again. Static analysis misses dynamic calls, and the doc lists those limits.
