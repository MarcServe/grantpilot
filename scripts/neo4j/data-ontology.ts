/**
 * The data layer of the knowledge graph: how rows in the Supabase database become nodes and
 * relationships. It sits beside ./ontology.ts (the code layer and the domain concepts).
 *
 * Three kinds of data nodes:
 *   1. Row nodes: one node per table row, labelled from TABLE_LABELS (Grant, BusinessProfile,
 *      EligibilityAssessment, ...). Foreign-key-like columns (grant_id, profileId, ...) become
 *      relationships between rows.
 *   2. Shared value nodes: values that many rows have in common become ONE node that they all
 *      point at: Region, Sector, ApplicantType, Funder. This is what lets a graph answer "which
 *      grants share a region and a sector with this business?" by following links.
 *   3. Knowledge nodes: Criterion (one eligibility rule, shared by every grant that states it in
 *      the same words) and Fact (one eligibility fact a business has recorded about itself).
 *      Criteria are classified into the twelve FitArea nodes with the app's own classifyRule().
 *
 * The bridge to the code layer: each (:Table) node gets `rowLabel` and `rowCount` properties,
 * and FitArea nodes are shared by both layers.
 */

/** Table -> label for its rows. Tables not listed here are not loaded. */
export const TABLE_LABELS: Record<string, string> = {
  Grant: "Grant",
  BusinessProfile: "BusinessProfile",
  Organisation: "Organisation",
  OrganisationMember: "OrganisationMember",
  User: "User",
  EligibilityAssessment: "EligibilityAssessment",
  Application: "Application",
  ApplicationTask: "ApplicationTask",
  ApplicationOutcome: "ApplicationOutcome",
  Document: "Document",
  FounderFundingPack: "FounderFundingPack",
  SavedGrant: "SavedGrant",
  GrantMemory: "GrantMemory",
  ExpertGrantReview: "ExpertGrantReview",
  grant_links: "GrantLink",
  grant_sources: "GrantSource",
  grant_ai_intelligence: "GrantIntelligence",
  grant_criteria_answers: "CriterionAnswer",
  grant_criteria_documents: "CriteriaDocument",
  grant_preparation_checks: "PreparationCheck",
  cu_sessions: "WorkerSession",
  cu_session_items: "WorkerSessionItem",
  cu_task_types: "WorkerTaskType",
  EligibilityNotificationPreference: "NotificationPreference",
  NotificationLog: "NotificationLogEntry",
  StartUpLoanIntake: "StartUpLoanIntake",
  CommunityAccessCode: "CommunityAccessCode",
  CommunityAccessRedemption: "CommunityAccessRedemption",
  profile_ai_dna_cache: "ProfileDnaCache",
  RecommendationFeedback: "RecommendationFeedback",
};

/**
 * Operational tables: logs, queues and counters. Loaded only with --include-logs, because they
 * are large (about 75,000 rows) and describe how jobs ran rather than what the business knows.
 */
export const LOG_TABLE_LABELS: Record<string, string> = {
  CronRunLog: "CronRun",
  Usage: "UsageRecord",
  eligibility_deep_score_queue: "DeepScoreQueueItem",
  grant_intelligence_queue: "IntelligenceQueueItem",
  grant_discovery_queue: "DiscoveryQueueItem",
  grant_source_import_runs: "SourceImportRun",
  grant_source_review_queue: "SourceReviewItem",
  cu_session_logs: "WorkerSessionLog",
  criteria_refresh_runs: "CriteriaRefreshRun",
};

/** Never copied: they hold credentials or keys. */
export const SECRET_TABLES = ["PortalCredential", "vault", "ai_provider_settings", "worker_settings"];

/** Columns never copied, in any table or nested JSON: secrets, embeddings and screenshots. */
export const DROP_COLUMN = /embedding|base64|screenshot|token|secret|password|passcode|credential|api_?key|encrypt|cipher|^code$|^code_hash$/i;

/** Column prefix (from xxxId / xxx_id) -> the table its value points at. */
export const FK_PREFIX_TABLE: Record<string, string> = {
  grant: "Grant",
  profile: "BusinessProfile",
  businessprofile: "BusinessProfile",
  organisation: "Organisation",
  org: "Organisation",
  user: "User",
  createdby: "User",
  application: "Application",
  session: "cu_sessions",
  item: "cu_session_items",
  source: "grant_sources",
  code: "CommunityAccessCode",
  intake: "StartUpLoanIntake",
  pack: "FounderFundingPack",
  document: "Document",
};

/**
 * Named relationships for the links that carry the domain's meaning, matching the concept
 * relationships in ./ontology.ts. `reverse` flips the direction so it reads naturally:
 * (Organisation)-[:HAS_PROFILE]->(BusinessProfile) rather than profile -> organisation.
 * Every other link is called FOR_<TARGET>, such as FOR_GRANT or FOR_ORGANISATION.
 */
export const FK_RELATIONSHIPS: Record<string, { type: string; reverse?: boolean }> = {
  "EligibilityAssessment.grant_id": { type: "ASSESSES" },
  "EligibilityAssessment.profile_id": { type: "FOR_PROFILE" },
  "Application.grantId": { type: "APPLIES_TO" },
  "Application.organisationId": { type: "SUBMITS", reverse: true },
  "Application.profileId": { type: "USES_PROFILE" },
  "Application.createdById": { type: "CREATED_BY" },
  "BusinessProfile.organisationId": { type: "HAS_PROFILE", reverse: true },
  "OrganisationMember.userId": { type: "MEMBER", reverse: true },
  "OrganisationMember.organisationId": { type: "MEMBER_OF" },
  "SavedGrant.grant_id": { type: "SAVES" },
  "grant_ai_intelligence.grant_id": { type: "DESCRIBES" },
  "grant_links.grant_id": { type: "LINK_FOR" },
  "Document.profileId": { type: "HAS_DOCUMENT", reverse: true },
  "ApplicationOutcome.applicationId": { type: "OUTCOME_OF" },
  "ApplicationTask.applicationId": { type: "TASK_OF" },
};

/** Id columns not turned into links, because the same link is one hop away (assessment -> profile -> organisation). */
export const SKIP_FK = new Set(["EligibilityAssessment.organisation_id"]);

/** Labels for value and knowledge nodes, and the property that identifies each. */
export const DERIVED_LABELS: Record<string, string> = {
  Region: "key",
  Sector: "key",
  ApplicantType: "key",
  Funder: "key",
  Criterion: "id",
  Fact: "id",
};

/** Relationship types the derived nodes use. */
export const DERIVED_REL_TYPES = [
  "OPEN_IN", // (Grant)->(Region)
  "LOCATED_IN", // (BusinessProfile)->(Region)
  "SEEKS_FUNDING_IN", // (BusinessProfile)->(Region)
  "PART_OF", // (Region)->(Region)
  "TARGETS_SECTOR", // (Grant)->(Sector)
  "IN_SECTOR", // (BusinessProfile)->(Sector)
  "OPEN_TO", // (Grant)->(ApplicantType)
  "OFFERED_BY", // (Grant)->(Funder)
  "HAS_CRITERION", // (Grant)->(Criterion), kind = eligibility | hard_gate | exclusion
  "GROUPED_INTO", // (Criterion)->(FitArea), by lib/fit-areas.ts classifyRule()
  "HAS_FACT", // (BusinessProfile)->(Fact)
  "MET", // (EligibilityAssessment)->(Criterion): the score explanation says it is met
  "MISSING", // (EligibilityAssessment)->(Criterion): the score explanation says it is missing
];

/**
 * A small location hierarchy, so "open in the UK" reaches a business in London by following
 * PART_OF links. Matched case-insensitively against region names found in the data.
 */
export const REGION_PARENTS: Record<string, string> = {
  England: "United Kingdom",
  Scotland: "United Kingdom",
  Wales: "United Kingdom",
  "Northern Ireland": "United Kingdom",
  London: "England",
  "South East": "England",
  "South West": "England",
  "East of England": "England",
  "East Midlands": "England",
  "West Midlands": "England",
  "North East": "England",
  "North West": "England",
  "Yorkshire and the Humber": "England",
  "United Kingdom": "Europe",
  Ireland: "Europe",
  "European Union": "Europe",
};

/**
 * Synonyms: different words in the data for the same place. Mapping them to one node is
 * canonicalisation, a core ontology job. The original wording is kept on the relationship.
 */
export const REGION_ALIASES: Record<string, string> = {
  uk: "United Kingdom",
  "u.k.": "United Kingdom",
  "great britain": "United Kingdom",
  eu: "European Union",
  "greater london": "London",
  usa: "United States",
  us: "United States",
  "u.s.": "United States",
};

/** Every label the data graph can use, with its key property. */
export function dataLabels(): Record<string, string> {
  const out: Record<string, string> = { ...DERIVED_LABELS };
  for (const label of [...Object.values(TABLE_LABELS), ...Object.values(LOG_TABLE_LABELS)]) out[label] = "id";
  return out;
}

const upperSnake = (label: string) => label.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
export const defaultFkType = (targetLabel: string) => `FOR_${upperSnake(targetLabel)}`;

/** Every relationship type the data graph can use. */
export function dataRelTypes(): string[] {
  const labels = [...Object.values(TABLE_LABELS), ...Object.values(LOG_TABLE_LABELS)];
  return [...new Set([...Object.values(FK_RELATIONSHIPS).map((r) => r.type), ...labels.map(defaultFkType), ...DERIVED_REL_TYPES])];
}
