/**
 * Reads the GrantsCopilot source code and writes a knowledge graph of it to
 * scripts/neo4j/out/repo-graph.json, following the ontology in ./ontology.ts.
 *
 *   npm run graph:extract          # writes the JSON (no database needed)
 *   npm run graph:load             # loads the JSON into Neo4j (see load-repo-graph.ts)
 *
 * It parses TypeScript with ts-morph (a friendly wrapper round the TypeScript compiler), so it
 * reads the code's syntax tree rather than guessing from text. No code is executed and no
 * database is touched. Only SQL migrations and prisma/schema.prisma are read as plain text.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  Node,
  Project,
  SyntaxKind,
  type CallExpression,
} from "ts-morph";
import {
  CONCEPTS,
  CONCEPT_RELATIONS,
  EXTRA_LABELS,
  NODE_LABELS,
  RELATIONSHIP_TYPES,
  SERVICE_ENV_PREFIXES,
  SERVICE_HOSTS,
  SERVICE_KIND,
  SERVICE_PACKAGES,
  type ExtraLabel,
  type NodeLabel,
  type RelationshipType,
} from "./ontology";

const ROOT = process.cwd();
const CODE_DIRS = ["app", "lib", "components", "inngest"];
const EXTRA_FILES = ["middleware.ts"];
export const OUT_FILE = path.join(ROOT, "scripts/neo4j/out/repo-graph.json");

type Primitive = string | number | boolean;
type PropValue = Primitive | Primitive[];
export type GraphNode = { label: NodeLabel; extraLabels: ExtraLabel[]; key: string; props: Record<string, PropValue> };
export type GraphRel = {
  type: RelationshipType;
  fromLabel: NodeLabel;
  fromKey: string;
  toLabel: NodeLabel;
  toKey: string;
  props: Record<string, PropValue>;
};
type Ref = { label: NodeLabel; key: string };

// ---------------------------------------------------------------------------------------------
// The graph being built. Nodes and relationships are de-duplicated here, before Neo4j sees them.
// ---------------------------------------------------------------------------------------------
const nodes = new Map<string, GraphNode>();
const rels = new Map<string, GraphRel>();

function addNode(label: NodeLabel, key: string, props: Record<string, PropValue | undefined> = {}, extra: ExtraLabel[] = []): Ref {
  const id = `${label}|${key}`;
  const existing = nodes.get(id);
  const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Record<string, PropValue>;
  if (existing) {
    Object.assign(existing.props, clean);
    for (const e of extra) if (!existing.extraLabels.includes(e)) existing.extraLabels.push(e);
  } else {
    nodes.set(id, { label, extraLabels: [...extra], key, props: { [NODE_LABELS[label].key]: key, ...clean } });
  }
  return { label, key };
}

/** Adds a relationship. List-valued props are merged, so repeated sightings add up. */
function addRel(type: RelationshipType, from: Ref, to: Ref, props: Record<string, PropValue> = {}) {
  const spec = RELATIONSHIP_TYPES[type];
  if (!(spec.from as readonly string[]).includes(from.label) || !(spec.to as readonly string[]).includes(to.label)) {
    throw new Error(`Ontology violation: (${from.label})-[:${type}]->(${to.label})`);
  }
  if (from.label === to.label && from.key === to.key) return;
  const id = `${type}|${from.label}|${from.key}|${to.label}|${to.key}`;
  const existing = rels.get(id);
  if (!existing) {
    rels.set(id, { type, fromLabel: from.label, fromKey: from.key, toLabel: to.label, toKey: to.key, props: { ...props } });
    return;
  }
  for (const [k, v] of Object.entries(props)) {
    const old = existing.props[k];
    if (Array.isArray(v) && Array.isArray(old)) existing.props[k] = [...new Set([...old, ...v])] as Primitive[];
    else if (typeof v === "number" && typeof old === "number" && k === "count") existing.props[k] = old + v;
    else existing.props[k] = v;
  }
}

// ---------------------------------------------------------------------------------------------
// Step 1: find the files and classify them (File, Page, ApiRoute, Layout).
// ---------------------------------------------------------------------------------------------
const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join("/");

/** app/(dashboard)/grants/[id]/page.tsx -> /grants/[id] */
function appRoute(file: string): string {
  const parts = file.split("/").slice(1, -1).filter((p) => !(p.startsWith("(") && p.endsWith(")")) && !p.startsWith("@"));
  return "/" + parts.join("/");
}

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const project = new Project({
  tsConfigFilePath: path.join(ROOT, "tsconfig.json"),
  skipAddingFilesFromTsConfig: true,
  skipFileDependencyResolution: true,
});
for (const dir of CODE_DIRS) project.addSourceFilesAtPaths(path.join(ROOT, dir, "**/*.{ts,tsx}"));
for (const f of EXTRA_FILES) if (fs.existsSync(path.join(ROOT, f))) project.addSourceFileAtPath(path.join(ROOT, f));

const sourceFiles = project.getSourceFiles().filter((sf) => !sf.getFilePath().endsWith(".d.ts"));
const fileSet = new Set(sourceFiles.map((sf) => rel(sf.getFilePath())));
const apiRoutes: Array<{ route: string; path: string; pattern: RegExp; dynamic: boolean }> = [];

for (const sf of sourceFiles) {
  const file = rel(sf.getFilePath());
  const base = path.basename(file);
  const extra: ExtraLabel[] = [];
  const props: Record<string, PropValue | undefined> = {
    name: base,
    layer: file.split("/")[0] === "middleware.ts" ? "middleware" : file.split("/")[0],
    lines: sf.getEndLineNumber(),
    isClient: /^\s*["']use client["']/.test(sf.getFullText()),
  };
  if (file.startsWith("app/") && /^page\.(tsx|ts|jsx)$/.test(base)) {
    extra.push("Page");
    props.route = appRoute(file);
  } else if (file.startsWith("app/") && /^route\.(ts|tsx)$/.test(base)) {
    extra.push("ApiRoute");
    const route = appRoute(file);
    props.route = route;
    props.methods = HTTP_METHODS.filter((m) => sf.getExportedDeclarations().has(m));
    const pattern = new RegExp(
      "^" + route.split("/").map((seg) => (/^\[\.\.\..+\]$/.test(seg) ? ".+" : /^\[.+\]$/.test(seg) ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/") + "/?$"
    );
    apiRoutes.push({ route, path: file, pattern, dynamic: route.includes("[") });
  } else if (file.startsWith("app/") && /^layout\.(tsx|ts)$/.test(base)) {
    extra.push("Layout");
    props.route = appRoute(file);
  }
  addNode("File", file, props, extra);
}
// Prefer static routes over dynamic ones when both match a fetch URL.
apiRoutes.sort((a, b) => Number(a.dynamic) - Number(b.dynamic));

// ---------------------------------------------------------------------------------------------
// Step 2: resolve imports, so a name used in one file can be traced to where it is defined.
// ---------------------------------------------------------------------------------------------
function resolveModule(fromFile: string, spec: string): string | undefined {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  else return undefined;
  for (const suffix of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (fileSet.has(base + suffix)) return base + suffix;
  }
  return undefined;
}

const packageName = (spec: string) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);

type ImportBinding = { file: string; name: string } | { pkg: string };
const importMaps = new Map<string, Map<string, ImportBinding>>();
const reExports = new Map<string, Map<string, { file: string; name: string }>>();

for (const sf of sourceFiles) {
  const file = rel(sf.getFilePath());
  const map = new Map<string, ImportBinding>();
  for (const imp of sf.getImportDeclarations()) {
    const spec = imp.getModuleSpecifierValue();
    const target = resolveModule(file, spec);
    if (target) {
      addRel("IMPORTS", { label: "File", key: file }, { label: "File", key: target }, { typeOnly: imp.isTypeOnly() });
      const def = imp.getDefaultImport();
      if (def) map.set(def.getText(), { file: target, name: "default" });
      const ns = imp.getNamespaceImport();
      if (ns) map.set(ns.getText(), { file: target, name: "*" });
      for (const n of imp.getNamedImports()) {
        map.set(n.getAliasNode()?.getText() ?? n.getName(), { file: target, name: n.getName() });
      }
    } else if (!spec.startsWith(".") && !spec.startsWith("@/")) {
      const pkg = packageName(spec);
      const bind: ImportBinding = { pkg };
      const def = imp.getDefaultImport();
      if (def) map.set(def.getText(), bind);
      const ns = imp.getNamespaceImport();
      if (ns) map.set(ns.getText(), bind);
      for (const n of imp.getNamedImports()) map.set(n.getAliasNode()?.getText() ?? n.getName(), bind);
    }
  }
  importMaps.set(file, map);

  const rx = new Map<string, { file: string; name: string }>();
  for (const exp of sf.getExportDeclarations()) {
    const spec = exp.getModuleSpecifierValue();
    if (!spec) continue;
    const target = resolveModule(file, spec);
    if (!target) continue;
    addRel("IMPORTS", { label: "File", key: file }, { label: "File", key: target }, { typeOnly: exp.isTypeOnly(), reExport: true });
    for (const n of exp.getNamedExports()) rx.set(n.getAliasNode()?.getText() ?? n.getName(), { file: target, name: n.getName() });
  }
  reExports.set(file, rx);
}

// ---------------------------------------------------------------------------------------------
// Step 3: find the code units of each file: top-level functions and Inngest jobs.
// Everything inside a unit (nested callbacks included) is credited to that unit.
// ---------------------------------------------------------------------------------------------
type Unit = { ref: Ref; name: string; node: Node; file: string };
const unitsByFile = new Map<string, Map<string, Unit>>(); // file -> exported/local name -> unit
const unitByNode = new Map<Node, Unit>();

const containsJsx = (n: Node) =>
  n.getFirstDescendant((d) => d.isKind(SyntaxKind.JsxElement) || d.isKind(SyntaxKind.JsxSelfClosingElement) || d.isKind(SyntaxKind.JsxFragment)) !== undefined;

function stringProp(obj: Node | undefined, prop: string): string | undefined {
  if (!obj || !Node.isObjectLiteralExpression(obj)) return undefined;
  const p = obj.getProperty(prop);
  if (!p || !Node.isPropertyAssignment(p)) return undefined;
  const init = p.getInitializer();
  if (init && (Node.isStringLiteral(init) || Node.isNoSubstitutionTemplateLiteral(init))) return init.getLiteralValue();
  return undefined;
}

const jobEventTriggers: Array<{ job: Ref; event: string }> = [];

for (const sf of sourceFiles) {
  const file = rel(sf.getFilePath());
  const fileRef: Ref = { label: "File", key: file };
  const units = new Map<string, Unit>();
  const isTsx = file.endsWith(".tsx");

  const addFunctionUnit = (name: string, node: Node, exported: boolean, isDefault: boolean, isAsync: boolean) => {
    const isComponent = isTsx && /^[A-Z]/.test(name) && containsJsx(node);
    const ref = addNode(
      "Function",
      `${file}#${name}`,
      { name, file, exported, isDefault, isAsync, line: node.getStartLineNumber() },
      isComponent ? ["Component"] : []
    );
    addRel("DEFINES", fileRef, ref);
    const unit: Unit = { ref, name, node, file };
    units.set(name, unit);
    if (isDefault) units.set("default", unit);
    unitByNode.set(node, unit);
  };

  for (const fn of sf.getFunctions()) {
    const name = fn.getName() ?? "default";
    addFunctionUnit(name, fn, fn.isExported(), fn.isDefaultExport(), fn.isAsync());
  }

  for (const stmt of sf.getVariableStatements()) {
    for (const decl of stmt.getDeclarations()) {
      const init = decl.getInitializer();
      if (!init) continue;
      const name = decl.getName();
      const exported = stmt.isExported();

      // inngest.createFunction({ id, name }, { cron } | { event }, handler)
      if (Node.isCallExpression(init) && init.getExpression().getText().endsWith("createFunction")) {
        const [config, trigger] = init.getArguments();
        const jobId = stringProp(config, "id") ?? name;
        const triggers = trigger && Node.isArrayLiteralExpression(trigger) ? trigger.getElements() : [trigger];
        const crons = triggers.map((t) => stringProp(t, "cron")).filter((v): v is string => !!v);
        const events = triggers.map((t) => stringProp(t, "event")).filter((v): v is string => !!v);
        const ref = addNode("BackgroundJob", `inngest:${jobId}`, {
          name: stringProp(config, "name") ?? jobId,
          inngestId: jobId,
          kind: "inngest",
          trigger: crons.length ? "cron" : events.length ? "event" : "unknown",
          schedule: crons[0],
          exportName: name,
          file,
        });
        addRel("DEFINES", fileRef, ref);
        for (const ev of events) jobEventTriggers.push({ job: ref, event: ev });
        const unit: Unit = { ref, name, node: init, file };
        units.set(name, unit);
        unitByNode.set(init, unit);
        continue;
      }

      const fnLike =
        Node.isArrowFunction(init) || Node.isFunctionExpression(init)
          ? init
          : Node.isCallExpression(init)
            ? init.getArguments().find((a) => Node.isArrowFunction(a) || Node.isFunctionExpression(a))
            : undefined;
      if (fnLike) {
        const isAsync = (Node.isArrowFunction(fnLike) || Node.isFunctionExpression(fnLike)) && fnLike.isAsync();
        addFunctionUnit(name, init, exported, false, isAsync);
      }
    }
  }

  // `export default Foo` where Foo is a local unit
  const defaultExport = sf.getExportAssignments().find((e) => !e.isExportEquals());
  if (defaultExport && !units.has("default")) {
    const local = units.get(defaultExport.getExpression().getText());
    if (local) units.set("default", local);
  }
  unitsByFile.set(file, units);
}

/** Finds the unit a name refers to, following imports and one level of re-exports. */
function resolveName(file: string, localName: string, member?: string): Unit | undefined {
  const local = unitsByFile.get(file)?.get(localName);
  if (local) return local;
  const bind = importMaps.get(file)?.get(localName);
  if (!bind || "pkg" in bind) return undefined;
  const exportedName = bind.name === "*" ? member : bind.name;
  if (!exportedName) return undefined;
  return resolveExport(bind.file, exportedName, 0);
}

function resolveExport(file: string, name: string, depth: number): Unit | undefined {
  const unit = unitsByFile.get(file)?.get(name);
  if (unit) return unit;
  if (depth > 3) return undefined;
  const rx = reExports.get(file)?.get(name);
  if (rx) return resolveExport(rx.file, rx.name, depth + 1);
  const bind = importMaps.get(file)?.get(name); // `import { x } from "./y"; export { x }`
  if (bind && !("pkg" in bind) && bind.name !== "*") return resolveExport(bind.file, bind.name, depth + 1);
  return undefined;
}

/** The unit (or, for module-level code, the file) a piece of code belongs to. */
function ownerOf(n: Node, fileRef: Ref): Ref {
  for (let cur: Node | undefined = n; cur; cur = cur.getParent()) {
    const unit = unitByNode.get(cur);
    if (unit) return unit.ref;
  }
  return fileRef;
}

// ---------------------------------------------------------------------------------------------
// Step 4: walk every call, JSX tag, string and env-var read, and turn them into relationships.
// ---------------------------------------------------------------------------------------------
const WRITE_OPS = new Set(["insert", "upsert", "update", "delete"]);
const tablesFromCode = new Set<string>();

/** Collects the method names chained after a call: from(x).select().eq() -> [select, eq] */
function chainedMethods(call: CallExpression): string[] {
  const names: string[] = [];
  let cur: Node = call;
  for (;;) {
    const parent = cur.getParent();
    if (parent && Node.isPropertyAccessExpression(parent) && parent.getExpression() === cur) {
      names.push(parent.getName());
      const grand = parent.getParent();
      if (grand && Node.isCallExpression(grand) && grand.getExpression() === parent) {
        cur = grand;
        continue;
      }
    }
    return names;
  }
}

/** The literal text of a URL argument, with ${...} holes replaced by "X". */
function literalUrl(arg: Node | undefined): string | undefined {
  if (!arg) return undefined;
  if (Node.isStringLiteral(arg) || Node.isNoSubstitutionTemplateLiteral(arg)) return arg.getLiteralValue();
  if (Node.isTemplateExpression(arg)) {
    return arg.getHead().getLiteralText() + arg.getTemplateSpans().map((s) => "X" + s.getLiteral().getLiteralText()).join("");
  }
  return undefined;
}

function serviceRef(name: string): Ref {
  return addNode("ExternalService", name, { kind: SERVICE_KIND[name] ?? "other" });
}

for (const sf of sourceFiles) {
  const file = rel(sf.getFilePath());
  const fileRef: Ref = { label: "File", key: file };
  const imports = importMaps.get(file)!;

  // Services by package import, credited to the unit that uses the imported name.
  const pkgNames = new Map<string, string>();
  for (const [localName, bind] of imports) {
    if ("pkg" in bind && SERVICE_PACKAGES[bind.pkg]) pkgNames.set(localName, SERVICE_PACKAGES[bind.pkg]);
  }
  for (const imp of sf.getImportDeclarations()) {
    const svc = SERVICE_PACKAGES[packageName(imp.getModuleSpecifierValue())];
    if (svc && !imp.isTypeOnly()) addRel("USES_SERVICE", fileRef, serviceRef(svc), { via: ["import"] });
  }
  if (pkgNames.size) {
    sf.forEachDescendant((n) => {
      if (!Node.isIdentifier(n)) return;
      const svc = pkgNames.get(n.getText());
      if (!svc || n.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) return;
      const owner = ownerOf(n, fileRef);
      if (owner.label !== "File") addRel("USES_SERVICE", owner, serviceRef(svc), { via: ["import"] });
    });
  }

  sf.forEachDescendant((n) => {
    // process.env.OPENAI_API_KEY -> OpenAI
    if (Node.isPropertyAccessExpression(n) && n.getExpression().getText() === "process.env") {
      const envName = n.getName();
      const match = SERVICE_ENV_PREFIXES.find(([prefix]) => envName.startsWith(prefix));
      if (match) addRel("USES_SERVICE", ownerOf(n, fileRef), serviceRef(match[1]), { via: ["env"] });
      return;
    }

    // URL strings naming a known host; fit-area ids such as "G04"
    if (Node.isStringLiteral(n) || Node.isNoSubstitutionTemplateLiteral(n) || Node.isTemplateHead(n) || Node.isTemplateMiddle(n) || Node.isTemplateTail(n)) {
      const text = n.getLiteralText();
      if (/^https?:\/\//.test(text)) {
        const host = SERVICE_HOSTS.find(([h]) => text.includes(h));
        if (host) addRel("USES_SERVICE", ownerOf(n, fileRef), serviceRef(host[1]), { via: ["url"] });
      }
      if (/^G(0[1-9]|1[0-2])$/.test(text)) {
        addRel("CHECKS_AREA", ownerOf(n, fileRef) as Ref, { label: "FitArea", key: text });
      }
      return;
    }

    // An event built ahead of inngest.send: { name: "grant-sync/source.requested", data: {...} }
    if (Node.isObjectLiteralExpression(n) && n.getProperty("data")) {
      const ev = stringProp(n, "name");
      if (ev && /^[a-z][a-z-]*\/[a-z][a-z.-]*$/.test(ev)) addRel("SENDS_EVENT", ownerOf(n, fileRef), addNode("Event", ev));
      return;
    }

    // <Component /> -> RENDERS
    if (Node.isJsxOpeningElement(n) || Node.isJsxSelfClosingElement(n)) {
      const tag = n.getTagNameNode().getText();
      if (!/^[A-Z]/.test(tag)) return;
      const [head, member] = tag.split(".");
      const target = resolveName(file, head, member);
      if (target && target.ref.label === "Function") {
        const owner = ownerOf(n, fileRef);
        if (owner.label !== "BackgroundJob") addRel("RENDERS", owner, target.ref);
      }
      return;
    }

    if (!Node.isCallExpression(n)) return;
    const callee = n.getExpression();
    const calleeText = callee.getText();
    const owner = ownerOf(n, fileRef);

    // supabase.from("Grant").select(...)
    if (Node.isPropertyAccessExpression(callee) && callee.getName() === "from") {
      const table = literalUrl(n.getArguments()[0]);
      if (table && /^[A-Za-z_][A-Za-z0-9_]*$/.test(table) && !/\.storage\b/.test(callee.getExpression().getText())) {
        const ops = chainedMethods(n).filter((m) => m === "select" || WRITE_OPS.has(m));
        const writes = ops.filter((o) => WRITE_OPS.has(o));
        tablesFromCode.add(table);
        const tableRef = addNode("Table", table, {});
        if (writes.length) addRel("WRITES_TABLE", owner, tableRef, { ops: writes, count: 1 });
        else addRel("READS_TABLE", owner, tableRef, { ops: ops.length ? ops : ["select"], count: 1 });
      }
      return;
    }

    // inngest.send({ name: "x/y" }) / step.sendEvent("id", { name: "x/y" })
    if (/(^|\.)inngest\.send$/.test(calleeText) || /\.sendEvent$/.test(calleeText)) {
      for (const arg of n.getArguments()) {
        arg.forEachDescendant((d) => {
          if (Node.isPropertyAssignment(d) && d.getName() === "name") {
            const v = d.getInitializer();
            if (v && (Node.isStringLiteral(v) || Node.isNoSubstitutionTemplateLiteral(v)) && v.getLiteralValue().includes("/")) {
              addRel("SENDS_EVENT", owner, addNode("Event", v.getLiteralValue()));
            }
          }
        });
        if (Node.isObjectLiteralExpression(arg)) {
          const ev = stringProp(arg, "name");
          if (ev) addRel("SENDS_EVENT", owner, addNode("Event", ev));
        }
      }
      return;
    }

    // fetch("/api/grants/123") -> the app's own API route
    if (calleeText === "fetch") {
      const url = literalUrl(n.getArguments()[0])?.split("?")[0];
      if (url?.startsWith("/api/")) {
        const route = apiRoutes.find((r) => r.pattern.test(url));
        if (route) {
          const method = stringProp(n.getArguments()[1], "method") ?? "GET";
          addRel("FETCHES", owner, { label: "File", key: route.path }, { methods: [method.toUpperCase()] });
        }
      }
      return;
    }

    // foo() / ns.foo() -> CALLS
    let target: Unit | undefined;
    if (Node.isIdentifier(callee)) target = resolveName(file, callee.getText());
    else if (Node.isPropertyAccessExpression(callee) && Node.isIdentifier(callee.getExpression())) {
      const bind = imports.get(callee.getExpression().getText());
      if (bind && !("pkg" in bind) && bind.name === "*") target = resolveName(file, callee.getExpression().getText(), callee.getName());
    }
    if (target && target.ref.label === "Function") addRel("CALLS", owner, target.ref, { count: 1 });
  });
}

// Inngest events -> the jobs they trigger
for (const { job, event } of jobEventTriggers) addRel("TRIGGERS", addNode("Event", event), job);

// ---------------------------------------------------------------------------------------------
// Step 5: Vercel crons from vercel.json.
// ---------------------------------------------------------------------------------------------
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as { crons?: Array<{ path: string; schedule: string }> };
for (const cron of vercel.crons ?? []) {
  const job = addNode("BackgroundJob", `vercel:${cron.path}`, {
    name: cron.path.replace(/^\/api\/cron\//, ""),
    kind: "vercel_cron",
    trigger: "cron",
    schedule: cron.schedule,
    route: cron.path,
  });
  const route = apiRoutes.find((r) => r.route === cron.path);
  if (route) addRel("INVOKES", job, { label: "File", key: route.path });
}

// ---------------------------------------------------------------------------------------------
// Step 6: tables, columns and foreign keys from the SQL migrations and the Prisma schema.
// ---------------------------------------------------------------------------------------------
const tableColumns = new Map<string, Set<string>>();
const addColumns = (table: string, cols: string[]) => {
  const set = tableColumns.get(table) ?? new Set<string>();
  cols.forEach((c) => set.add(c));
  tableColumns.set(table, set);
};
const ident = String.raw`(?:public\.)?"?([A-Za-z_][A-Za-z0-9_]*)"?`;
const SQL_KEYWORDS = new Set(["CONSTRAINT", "PRIMARY", "UNIQUE", "FOREIGN", "CHECK", "EXCLUDE", "LIKE"]);

const migrationDir = path.join(ROOT, "supabase/migrations");
const firstCreated = new Map<string, string>();
for (const name of fs.readdirSync(migrationDir).filter((f) => f.endsWith(".sql")).sort()) {
  const sql = fs
    .readFileSync(path.join(migrationDir, name), "utf8")
    .replace(/--[^\n]*/g, ""); // DO $$ ... $$ blocks are kept: many migrations add columns inside them
  const migration = addNode("Migration", name, { number: parseInt(name, 10) || 0 });
  for (const stmt of sql.split(";")) {
    const create = stmt.match(new RegExp(String.raw`CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${ident}\s*\(([\s\S]*)\)`, "i"));
    if (create) {
      const [, table, body] = create;
      addRel("CREATES_TABLE", migration, addNode("Table", table, { inMigrations: true }));
      if (!firstCreated.has(table)) firstCreated.set(table, name);
      const cols: string[] = [];
      for (const line of body.split(/,\s*\n/)) {
        const m = line.trim().match(/^"?([A-Za-z_][A-Za-z0-9_]*)"?\s+\S/);
        if (!m || SQL_KEYWORDS.has(m[1].toUpperCase())) continue;
        cols.push(m[1]);
        const fk = line.match(new RegExp(String.raw`REFERENCES\s+${ident}`, "i"));
        if (fk) addRel("REFERENCES", { label: "Table", key: table }, addNode("Table", fk[1], {}), { columns: [m[1]] });
      }
      for (const fk of body.matchAll(new RegExp(String.raw`FOREIGN\s+KEY\s*\(\s*"?([A-Za-z0-9_]+)"?\s*\)\s*REFERENCES\s+${ident}`, "gi"))) {
        addRel("REFERENCES", { label: "Table", key: table }, addNode("Table", fk[2], {}), { columns: [fk[1]] });
      }
      addColumns(table, cols);
      continue;
    }
    for (const alter of stmt.matchAll(new RegExp(String.raw`ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${ident}((?:(?!ALTER\s+TABLE)[\s\S])*)`, "gi"))) {
      const [, table, rest] = alter;
      addRel("ALTERS_TABLE", migration, addNode("Table", table, { inMigrations: true }));
      const added = [...rest.matchAll(/ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?([^,]*)/gi)];
      addColumns(table, added.map((a) => a[1]));
      for (const a of added) {
        const fk = a[2].match(new RegExp(String.raw`REFERENCES\s+${ident}`, "i"));
        if (fk) addRel("REFERENCES", { label: "Table", key: table }, addNode("Table", fk[1], {}), { columns: [a[1]] });
      }
      for (const fk of rest.matchAll(new RegExp(String.raw`FOREIGN\s+KEY\s*\(\s*"?([A-Za-z0-9_]+)"?\s*\)\s*REFERENCES\s+${ident}`, "gi"))) {
        addRel("REFERENCES", { label: "Table", key: table }, addNode("Table", fk[2], {}), { columns: [fk[1]] });
      }
    }
  }
}

const prismaPath = path.join(ROOT, "prisma/schema.prisma");
const prismaModels = new Set<string>();
if (fs.existsSync(prismaPath)) {
  const prisma = fs.readFileSync(prismaPath, "utf8");
  for (const m of prisma.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
    const table = m[2].match(/@@map\("([^"]+)"\)/)?.[1] ?? m[1];
    prismaModels.add(table);
    addNode("Table", table, { prismaModel: m[1] });
  }
}

for (const n of nodes.values()) {
  if (n.label !== "Table") continue;
  n.props.inMigrations = n.props.inMigrations === true;
  n.props.inPrisma = prismaModels.has(n.key);
  n.props.usedInCode = tablesFromCode.has(n.key);
  const cols = tableColumns.get(n.key);
  if (cols) {
    n.props.columns = [...cols];
    n.props.columnCount = cols.size;
  }
  const first = firstCreated.get(n.key);
  if (first) n.props.createdIn = first;
}

// ---------------------------------------------------------------------------------------------
// Step 7: the domain layer: concepts, fit areas and how code maps onto them.
// ---------------------------------------------------------------------------------------------
for (const c of CONCEPTS) {
  const concept = addNode("Concept", c.name, { description: c.description });
  for (const t of c.tables) if (nodes.has(`Table|${t}`)) addRel("STORED_IN", concept, { label: "Table", key: t });
}
for (const [from, type, to] of CONCEPT_RELATIONS) addRel(type, { label: "Concept", key: from }, { label: "Concept", key: to });

for (const sf of sourceFiles) {
  const file = rel(sf.getFilePath());
  const lower = file.toLowerCase();
  for (const c of CONCEPTS) {
    if (c.filePattern?.test(path.posix.basename(lower)) || c.filePattern?.test(path.posix.dirname(lower).split("/").slice(1).join("/"))) {
      addRel("IMPLEMENTS_CONCEPT", { label: "File", key: file }, { label: "Concept", key: c.name }, { evidence: ["file name"] });
    }
  }
}
// A file whose code writes a concept's main table implements that concept, whatever it is called.
for (const r of rels.values()) {
  if (r.type !== "WRITES_TABLE") continue;
  const file = r.fromLabel === "File" ? r.fromKey : String(nodes.get(`${r.fromLabel}|${r.fromKey}`)?.props.file ?? "");
  const concept = CONCEPTS.find((c) => c.tables[0] === r.toKey);
  if (file && concept) addRel("IMPLEMENTS_CONCEPT", { label: "File", key: file }, { label: "Concept", key: concept.name }, { evidence: [`writes ${r.toKey}`] });
}

// Fit areas, read from lib/fit-areas.ts itself so the graph follows the code.
const fitFile = project.getSourceFile(path.join(ROOT, "lib/fit-areas.ts"));
if (fitFile) {
  const groups = fitFile.getVariableDeclaration("FIT_AREA_GROUPS")?.getInitializer();
  if (groups && Node.isObjectLiteralExpression(groups)) {
    for (const p of groups.getProperties()) {
      if (Node.isPropertyAssignment(p)) addNode("FitAreaGroup", p.getName(), { name: stringProp(groups, p.getName()) ?? p.getName() });
    }
  }
  const proof = fitFile.getVariableDeclaration("AREA_PROOF")?.getInitializer();
  const areas = fitFile.getVariableDeclaration("FIT_AREAS")?.getInitializer();
  if (areas && Node.isArrayLiteralExpression(areas)) {
    for (const el of areas.getElements()) {
      const id = stringProp(el, "id");
      if (!id) continue;
      const group = stringProp(el, "group");
      const area = addNode("FitArea", id, {
        name: stringProp(el, "name"),
        group,
        unresolved: stringProp(el, "unresolved"),
        proof: stringProp(proof, id),
      });
      if (group) addRel("IN_GROUP", area, { label: "FitAreaGroup", key: group });
      addRel("INSTANCE_OF", area, { label: "Concept", key: "FitArea" });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Step 8: drop relationships whose ends were never defined, then write the JSON.
// ---------------------------------------------------------------------------------------------
let dropped = 0;
for (const [id, r] of rels) {
  if (!nodes.has(`${r.fromLabel}|${r.fromKey}`) || !nodes.has(`${r.toLabel}|${r.toKey}`)) {
    rels.delete(id);
    dropped++;
  }
}

let commit = "unknown";
try {
  commit = execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim();
} catch {
  /* not a git checkout */
}

const graph = {
  generatedAt: new Date().toISOString(),
  commit,
  extraLabels: Object.keys(EXTRA_LABELS),
  nodes: [...nodes.values()],
  relationships: [...rels.values()],
};
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(graph, null, 1));

const count = <T,>(items: T[], key: (t: T) => string) =>
  items.reduce<Record<string, number>>((acc, t) => ((acc[key(t)] = (acc[key(t)] ?? 0) + 1), acc), {});
console.log(`Wrote ${rel(OUT_FILE)} at commit ${commit}`);
console.log("Nodes:", count(graph.nodes, (n) => [n.label, ...n.extraLabels].join(":")));
console.log("Relationships:", count(graph.relationships, (r) => r.type));
if (dropped) console.log(`Skipped ${dropped} relationships whose target was not found.`);
