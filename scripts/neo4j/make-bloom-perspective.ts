/**
 * Writes a Neo4j Bloom / Explore perspective for the business data: docs/neo4j/grantscopilot-business.bloom-perspective
 *
 *   npm run graph:perspective      # reads the live schema from Neo4j (NEO4J_* in .env.local)
 *
 * A perspective is a saved "lens" on the graph: which labels appear (as categories), their colour,
 * size and caption, and which relationship types can be followed. This one shows only the business
 * data and the domain concepts, and hides the code layer (files, functions, jobs...), so Bloom
 * opens on grants, businesses and matches instead of source code.
 *
 * Property names and types are read from the database itself (db.schema.nodeTypeProperties), so
 * the file always matches what is loaded. Import it in Bloom from the perspective gallery.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import neo4j from "neo4j-driver";

const envArg = process.argv.indexOf("--env");
const envPath = envArg > -1 ? process.argv[envArg + 1] : path.join(process.cwd(), ".env.local");
loadEnv({ path: envPath, quiet: true });
const OUT = path.join(process.cwd(), "docs/neo4j/grantscopilot-business.bloom-perspective");

/** The categories, in the order Bloom lists them: label, colour, size and preferred captions. */
const CATEGORIES: Array<{ label: string; color: string; size: number; caption: string[] }> = [
  // The two sides of the market and the match between them
  { label: "Grant", color: "#4C8EDA", size: 2, caption: ["name"] },
  { label: "BusinessProfile", color: "#F79767", size: 3, caption: ["businessName", "tradingName"] },
  { label: "Organisation", color: "#C990C0", size: 2, caption: ["name"] },
  { label: "EligibilityAssessment", color: "#8DCC93", size: 1, caption: ["score", "decision"] },
  // Why a match holds or fails
  { label: "Criterion", color: "#FFC454", size: 1, caption: ["text"] },
  { label: "FitArea", color: "#DA7194", size: 2, caption: ["name", "id"] },
  { label: "Fact", color: "#F16667", size: 1, caption: ["label", "value"] },
  // Shared values
  { label: "Region", color: "#57C7E3", size: 2, caption: ["name"] },
  { label: "Sector", color: "#D9C8AE", size: 1, caption: ["name"] },
  { label: "Funder", color: "#569480", size: 2, caption: ["name"] },
  { label: "ApplicantType", color: "#ECB5C9", size: 1, caption: ["name"] },
  // Applying
  { label: "Application", color: "#6DCE9E", size: 2, caption: ["status"] },
  { label: "ApplicationTask", color: "#A5ABB6", size: 1, caption: ["title", "status"] },
  { label: "ApplicationOutcome", color: "#FF756E", size: 1, caption: ["outcome", "status"] },
  { label: "SavedGrant", color: "#68BDF6", size: 1, caption: ["status"] },
  { label: "Document", color: "#DE9BF9", size: 1, caption: ["name", "fileName", "category"] },
  { label: "FounderFundingPack", color: "#FB95AF", size: 1, caption: ["title", "name"] },
  // Where grants come from
  { label: "GrantSource", color: "#FFD86E", size: 1, caption: ["source_name"] },
  { label: "GrantIntelligence", color: "#A3D9F5", size: 1, caption: ["status"] },
  { label: "GrantLink", color: "#B7E3C3", size: 1, caption: ["grant_name", "status"] },
  // People
  { label: "User", color: "#FFE081", size: 1, caption: ["name", "email"] },
  // The meaning layer
  { label: "Concept", color: "#9E7BCE", size: 3, caption: ["name"] },
];

const BUSINESS = new Set(CATEGORIES.map((c) => c.label));

const DATA_TYPE: Record<string, string> = {
  String: "string",
  Long: "number",
  Double: "number",
  Boolean: "boolean",
  DateTime: "DateTime",
  Date: "Date",
  Point: "Point",
};
const dataType = (types: string[]) => {
  const t = types[0] ?? "String";
  if (t.endsWith("Array")) return "array";
  return DATA_TYPE[t] ?? "string";
};

async function main() {
  if (!process.env.NEO4J_URI || !process.env.NEO4J_USERNAME || !process.env.NEO4J_PASSWORD) {
    console.error(`Missing NEO4J_* in ${envPath}.`);
    process.exit(1);
  }
  const driver = neo4j.driver(process.env.NEO4J_URI, neo4j.auth.basic(process.env.NEO4J_USERNAME, process.env.NEO4J_PASSWORD));
  const database = process.env.NEO4J_DATABASE || undefined;
  try {
    // Which properties each label has, and their types
    const nodeProps = await driver.executeQuery("CALL db.schema.nodeTypeProperties()", {}, { database });
    const propsByLabel = new Map<string, Map<string, string>>();
    for (const r of nodeProps.records) {
      const labels = r.get("nodeLabels") as string[];
      const prop = r.get("propertyName") as string | null;
      if (!prop) continue;
      for (const label of labels) {
        const m = propsByLabel.get(label) ?? new Map<string, string>();
        if (!m.has(prop)) m.set(prop, dataType((r.get("propertyTypes") as string[]) ?? []));
        propsByLabel.set(label, m);
      }
    }

    // Relationship types that run between business labels, and their properties
    const relRows = await driver.executeQuery(
      `MATCH (a)-[r]->(b)
       WHERE any(l IN labels(a) WHERE l IN $labels) AND any(l IN labels(b) WHERE l IN $labels)
       RETURN DISTINCT type(r) AS type`,
      { labels: [...BUSINESS] },
      { database }
    );
    const relProps = await driver.executeQuery("CALL db.schema.relTypeProperties()", {}, { database });
    const relTypeProps = new Map<string, Array<{ propertyKey: string; type: string; dataType: string }>>();
    for (const r of relProps.records) {
      const type = String(r.get("relType")).replace(/^:`|`$/g, "");
      const prop = r.get("propertyName") as string | null;
      if (!prop || prop === "runId") continue;
      const list = relTypeProps.get(type) ?? [];
      if (!list.some((p) => p.propertyKey === prop)) list.push({ propertyKey: prop, type, dataType: dataType((r.get("propertyTypes") as string[]) ?? []) });
      relTypeProps.set(type, list);
    }

    const now = Date.now();
    const HIDDEN = new Set(["repo", "runId"]);
    const categories = [
      { id: 0, name: "Other", color: "#848484", size: 1, icon: "no-icon", labels: [], properties: [], hiddenLabels: [], caption: [""], createdAt: now, lastEditedAt: now },
      ...CATEGORIES.map((c, i) => {
        const props = propsByLabel.get(c.label) ?? new Map<string, string>();
        const caption = c.caption.find((p) => props.has(p)) ?? [...props.keys()][0] ?? "";
        return {
          id: i + 1,
          name: c.label,
          color: c.color,
          size: c.size,
          icon: "no-icon",
          labels: [c.label],
          properties: [...props.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, dt]) => ({ name, exclude: HIDDEN.has(name), isCaption: name === caption, dataType: dt })),
          hiddenLabels: [],
          caption: [""],
          createdAt: now,
          lastEditedAt: now,
        };
      }),
    ];
    const relationshipTypes = relRows.records
      .map((r) => String(r.get("type")))
      .sort()
      .map((name) => ({ properties: relTypeProps.get(name) ?? [], name, id: name }));

    const perspective = {
      name: "GrantsCopilot business data",
      id: "grantscopilot-business-data",
      categories,
      relationshipTypes,
      palette: { colors: [...new Set(CATEGORIES.map((c) => c.color))].slice(0, 14), currentIndex: 0 },
      createdAt: now,
      lastEditedAt: now,
      templates: [],
      hiddenRelationshipTypes: [],
      hiddenCategories: [],
      // Labels with no category (File, Function, BackgroundJob, ...) are not shown at all.
      hideUncategorisedData: true,
      parentPerspectiveId: null,
      version: "1.4.1",
    };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(perspective, null, 2) + "\n");
    const missing = CATEGORIES.filter((c) => !propsByLabel.has(c.label)).map((c) => c.label);
    console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${categories.length - 1} categories, ${relationshipTypes.length} relationship types.`);
    if (missing.length) console.log(`Not in the database yet (category kept, no properties): ${missing.join(", ")}`);
  } finally {
    await driver.close();
  }
}

main().catch((err) => {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
