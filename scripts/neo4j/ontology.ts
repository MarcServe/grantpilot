/**
 * The ontology (schema) of the GrantsCopilot repository knowledge graph.
 *
 * An ontology says which KINDS of things exist (node labels), which KINDS of connections are
 * allowed between them (relationship types), and which facts each kind carries (properties).
 * The extractor only emits what is declared here, and the loader refuses anything else, so the
 * graph in Neo4j always matches this file. See docs/knowledge-graph.md for the walkthrough.
 *
 * Two layers live in one graph:
 *   1. The code layer (instance data, "ABox"): files, functions, jobs, tables, services, read
 *      straight from the source code, migrations and vercel.json.
 *   2. The domain layer (concepts, "TBox"): the business ideas the code serves, such as Grant,
 *      BusinessProfile and EligibilityAssessment, and how they relate. Written by hand below,
 *      because the meaning of the product is not something a parser can read.
 * IMPLEMENTS_CONCEPT, STORED_IN and INSTANCE_OF tie the two layers together.
 */

/** Every node label, the property that identifies one node of it, and what it means. */
export const NODE_LABELS = {
  File: { key: "path", description: "A source file under app/, lib/, components/ or inngest/, or middleware.ts." },
  Function: { key: "id", description: "A top-level function or arrow-function constant. id = '<path>#<name>'." },
  BackgroundJob: { key: "id", description: "An Inngest function (id 'inngest:<id>') or a Vercel cron entry (id 'vercel:<path>')." },
  Event: { key: "name", description: "An Inngest event name, such as 'eligibility/refresh.requested'." },
  Table: { key: "name", description: "A Postgres table in Supabase, from migrations, prisma/schema.prisma or code." },
  Migration: { key: "name", description: "A SQL file in supabase/migrations/." },
  ExternalService: { key: "name", description: "A third-party API or platform the app talks to." },
  Concept: { key: "name", description: "A domain concept of the grants business (the hand-written ontology layer)." },
  FitArea: { key: "id", description: "One of the twelve fit areas G01-G12 in lib/fit-areas.ts." },
  FitAreaGroup: { key: "id", description: "A group of fit areas: company, money or application." },
} as const;

/** Extra labels stacked on top of a main label. A node can carry several labels in Neo4j. */
export const EXTRA_LABELS = {
  Page: { on: "File", description: "A Next.js page (app/**/page.tsx). Has a 'route' property such as '/grants/[id]'." },
  ApiRoute: { on: "File", description: "A Next.js route handler (app/**/route.ts). Has 'route' and 'methods'." },
  Layout: { on: "File", description: "A Next.js layout (app/**/layout.tsx)." },
  Component: { on: "Function", description: "A React component: a PascalCase function in a .tsx file that returns JSX." },
} as const;

export type NodeLabel = keyof typeof NODE_LABELS;
export type ExtraLabel = keyof typeof EXTRA_LABELS;

/** Every relationship type, which labels it may connect, and what it means. */
export const RELATIONSHIP_TYPES = {
  // Code structure
  IMPORTS: { from: ["File"], to: ["File"], description: "The file imports another file of this repo." },
  DEFINES: { from: ["File"], to: ["Function", "BackgroundJob"], description: "The file declares this function or job." },
  CALLS: { from: ["Function", "BackgroundJob", "File"], to: ["Function"], description: "Code calls a function (resolved through imports)." },
  RENDERS: { from: ["Function", "File"], to: ["Function"], description: "A component renders another component as JSX." },
  FETCHES: { from: ["Function", "BackgroundJob", "File"], to: ["File"], description: "Code calls fetch('/api/...') on one of the app's own API routes." },
  // Data
  READS_TABLE: { from: ["Function", "BackgroundJob", "File"], to: ["Table"], description: "supabase.from(table).select(...)" },
  WRITES_TABLE: { from: ["Function", "BackgroundJob", "File"], to: ["Table"], description: "supabase.from(table).insert/upsert/update/delete(...). 'ops' lists which." },
  REFERENCES: { from: ["Table"], to: ["Table"], description: "A foreign key: a column of this table points at another table." },
  CREATES_TABLE: { from: ["Migration"], to: ["Table"], description: "The migration creates the table." },
  ALTERS_TABLE: { from: ["Migration"], to: ["Table"], description: "The migration changes the table (for example adds columns)." },
  // Background work
  SENDS_EVENT: { from: ["Function", "BackgroundJob", "File"], to: ["Event"], description: "Code sends an Inngest event (inngest.send / step.sendEvent)." },
  TRIGGERS: { from: ["Event"], to: ["BackgroundJob"], description: "The event starts the Inngest function." },
  INVOKES: { from: ["BackgroundJob"], to: ["File"], description: "A Vercel cron calls this API route on its schedule." },
  // Outside world
  USES_SERVICE: { from: ["Function", "BackgroundJob", "File"], to: ["ExternalService"], description: "Code talks to a third-party service. 'via' says how we know: import, url or env." },
  // Domain layer
  IMPLEMENTS_CONCEPT: { from: ["File"], to: ["Concept"], description: "The file is part of how a domain concept is built (heuristic, see 'evidence')." },
  STORED_IN: { from: ["Concept"], to: ["Table"], description: "Instances of the concept are kept in this table." },
  INSTANCE_OF: { from: ["FitArea"], to: ["Concept"], description: "A fit area is an instance of the FitArea concept." },
  IN_GROUP: { from: ["FitArea"], to: ["FitAreaGroup"], description: "The group a fit area belongs to." },
  CHECKS_AREA: { from: ["Function", "BackgroundJob", "File"], to: ["FitArea"], description: "Code refers to a fit area by its id (for example \"G04\")." },
  // Concept-to-concept relationships (see CONCEPT_RELATIONS)
  HAS_PROFILE: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  HAS_CRITERION: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  GROUPED_INTO: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  CHECKED_AGAINST: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  ASSESSES: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  FOR_PROFILE: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  APPLIES_TO: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  SUBMITS: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  ATTACHES: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  NOTIFIES_ABOUT: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
  OFFERED_BY: { from: ["Concept"], to: ["Concept"], description: "Domain relationship." },
} as const satisfies Record<string, { from: readonly NodeLabel[]; to: readonly NodeLabel[]; description: string }>;

export type RelationshipType = keyof typeof RELATIONSHIP_TYPES;

/**
 * The domain concepts. `tables` link a concept to where its data lives; `filePattern` is the
 * heuristic used for IMPLEMENTS_CONCEPT (matched against the file path).
 */
export const CONCEPTS: Array<{ name: string; description: string; tables: string[]; filePattern?: RegExp }> = [
  { name: "Organisation", description: "The customer account: a business and its members.", tables: ["Organisation", "OrganisationMember"], filePattern: /organisation|members?\b/ },
  { name: "BusinessProfile", description: "The Business DNA: the facts about a company that grants are matched against.", tables: ["BusinessProfile"], filePattern: /profile|business-dna|company-record|company-age|website-intel/ },
  { name: "Grant", description: "A funding opportunity, found by sync, discovery or a pasted link.", tables: ["Grant", "grant_links", "grant_ai_intelligence", "GrantMemory", "SavedGrant"], filePattern: /grant(?!-assistant)|funding|deadline/ },
  { name: "Funder", description: "The body that offers a grant and publishes its rules.", tables: ["grant_sources"], filePattern: /funder|grant-source/ },
  { name: "Criterion", description: "One eligibility rule of a grant, such as 'UK-registered SME' or 'up to 50% match'.", tables: ["grant_criteria_answers", "grant_criteria_documents"], filePattern: /criteria|criterion|hard-gates|fit-terms/ },
  { name: "FitArea", description: "One of the twelve areas every funding option is screened against (G01-G12).", tables: [], filePattern: /fit-/ },
  { name: "EligibilityAssessment", description: "A scored judgement of how well one profile fits one grant.", tables: ["EligibilityAssessment", "eligibility_deep_score_queue", "eligibility_ai_score_cache"], filePattern: /eligib|match|score|prescreen/ },
  { name: "Application", description: "An attempt to apply for a grant, including the worker session that fills the form.", tables: ["Application", "ApplicationTask", "ApplicationOutcome", "cu_sessions", "cu_session_items"], filePattern: /application|apply|cu-session|approve/ },
  { name: "Document", description: "Evidence the business uploads or the app drafts, such as accounts or a founder pack.", tables: ["Document", "FounderFundingPack"], filePattern: /document|founder-pack|upload/ },
  { name: "Notification", description: "An email or WhatsApp message: matches, digests, deadline reminders.", tables: ["NotificationLog", "EligibilityNotificationPreference"], filePattern: /notif|email|whatsapp|digest|reminder/ },
];

/**
 * How the domain concepts relate. This is the part of the ontology that says what the product
 * MEANS: a grant has criteria, each criterion falls into a fit area and is checked against the
 * business profile, and an eligibility assessment is the verdict for one profile and one grant.
 */
export const CONCEPT_RELATIONS: Array<[string, RelationshipType, string]> = [
  ["Organisation", "HAS_PROFILE", "BusinessProfile"],
  ["Grant", "OFFERED_BY", "Funder"],
  ["Grant", "HAS_CRITERION", "Criterion"],
  ["Criterion", "GROUPED_INTO", "FitArea"],
  ["Criterion", "CHECKED_AGAINST", "BusinessProfile"],
  ["EligibilityAssessment", "ASSESSES", "Grant"],
  ["EligibilityAssessment", "FOR_PROFILE", "BusinessProfile"],
  ["Organisation", "SUBMITS", "Application"],
  ["Application", "APPLIES_TO", "Grant"],
  ["Application", "ATTACHES", "Document"],
  ["Notification", "NOTIFIES_ABOUT", "Grant"],
];

/** Packages whose import means the file talks to a service. */
export const SERVICE_PACKAGES: Record<string, string> = {
  openai: "OpenAI",
  "@anthropic-ai/sdk": "Anthropic",
  "@google/genai": "Google Gemini",
  stripe: "Stripe",
  resend: "Resend",
  twilio: "Twilio",
  "@supabase/supabase-js": "Supabase",
  "@supabase/ssr": "Supabase",
  inngest: "Inngest",
};

/** Hosts in URL strings that identify a service. Checked as substrings. */
export const SERVICE_HOSTS: Array<[string, string]> = [
  ["api.openai.com", "OpenAI"],
  ["api.anthropic.com", "Anthropic"],
  ["generativelanguage.googleapis.com", "Google Gemini"],
  ["api.perplexity.ai", "Perplexity"],
  ["api.bing.microsoft.com", "Bing Search"],
  ["www.googleapis.com/customsearch", "Google Custom Search"],
  ["company-information.service.gov.uk", "Companies House"],
  ["grants.gov.au", "GrantConnect (Australia)"],
  ["grants.gov", "Grants.gov"],
  ["find-government-grants.service.gov.uk", "UK Find a Grant"],
  ["ec.europa.eu", "EU Funding & Tenders"],
  ["api.apify.com", "Apify"],
  ["api.canva.com", "Canva"],
  ["api.twilio.com", "Twilio"],
  ["api.resend.com", "Resend"],
];

/** Environment variable prefixes that identify a service. */
export const SERVICE_ENV_PREFIXES: Array<[string, string]> = [
  ["OPENAI_", "OpenAI"],
  ["ANTHROPIC_", "Anthropic"],
  ["CLAUDE_", "Anthropic"],
  ["GEMINI_", "Google Gemini"],
  ["PERPLEXITY_", "Perplexity"],
  ["BING_SEARCH_", "Bing Search"],
  ["GOOGLE_CSE_", "Google Custom Search"],
  ["COMPANIES_HOUSE_", "Companies House"],
  ["GRANTS_GOV_", "Grants.gov"],
  ["APIFY_", "Apify"],
  ["CANVA_", "Canva"],
  ["STRIPE_", "Stripe"],
  ["RESEND_", "Resend"],
  ["TWILIO_", "Twilio"],
  ["INNGEST_", "Inngest"],
  ["NEXT_PUBLIC_SUPABASE_", "Supabase"],
  ["SUPABASE_", "Supabase"],
];

export const SERVICE_KIND: Record<string, string> = {
  OpenAI: "ai",
  Anthropic: "ai",
  "Google Gemini": "ai",
  Perplexity: "ai",
  "Bing Search": "search",
  "Google Custom Search": "search",
  Apify: "search",
  "Companies House": "public-data",
  "Grants.gov": "public-data",
  "GrantConnect (Australia)": "public-data",
  "UK Find a Grant": "public-data",
  "EU Funding & Tenders": "public-data",
  Stripe: "payments",
  Resend: "email",
  Twilio: "messaging",
  Canva: "design",
  Supabase: "platform",
  Inngest: "platform",
  Vercel: "platform",
};
