/**
 * The documents an application asks for, and the ones a business already holds, as a short list
 * of kinds (pitch deck, business plan, accounts...). Used to make "Time to apply" personal: a
 * pitch deck already in the Data Vault saves the time of making one.
 */

export type ApplicationDocumentKind =
  | "pitch_deck"
  | "pitch_video"
  | "business_plan"
  | "accounts"
  | "budget"
  | "cash_flow"
  | "project_plan"
  | "cv"
  | "letter_of_support";

export const DOCUMENT_KIND_LABELS: Record<ApplicationDocumentKind, string> = {
  pitch_deck: "pitch deck",
  pitch_video: "pitch video",
  business_plan: "business plan",
  accounts: "accounts",
  budget: "project budget",
  cash_flow: "cash flow forecast",
  project_plan: "project plan",
  cv: "team CVs",
  letter_of_support: "letters of support",
};

/** Data Vault categories (lib/document-categories.ts) that count as each kind. */
const KIND_BY_CATEGORY: Record<string, ApplicationDocumentKind> = {
  pitch_deck: "pitch_deck",
  pitch_video: "pitch_video",
  demo_video: "pitch_video",
  business_plan: "business_plan",
  executive_summary: "business_plan",
  financial_statement: "accounts",
  audited_accounts: "accounts",
  management_accounts: "accounts",
  profit_and_loss: "accounts",
  balance_sheet: "accounts",
  budget: "budget",
  quotation: "budget",
  cash_flow_forecast: "cash_flow",
  financial_projections: "cash_flow",
  project_proposal: "project_plan",
  work_plan: "project_plan",
  statement_of_work: "project_plan",
  milestones_deliverables: "project_plan",
  cv_resume: "cv",
  letter_of_support: "letter_of_support",
  letter_of_intent: "letter_of_support",
  mou_partnership: "letter_of_support",
};

/** Wording for each kind, in a grant's text or a file name. */
const KIND_WORDING: Array<[ApplicationDocumentKind, RegExp]> = [
  ["pitch_deck", /\bpitch[\s_-]*deck|\bslide[\s_-]*deck|\binvestor[\s_-]*deck/i],
  ["pitch_video", /\b(?:pitch|video)[\s_-]*(?:video|pitch)\b|\bvideo (?:application|submission)/i],
  ["business_plan", /\bbusiness[\s_-]*plan/i],
  ["accounts", /\b(?:annual|statutory|audited|management|financial)[\s_-]*(?:accounts|statements?|reports?)\b|\baccounts\b|\bprofit[\s_-]*(?:and|&)[\s_-]*loss/i],
  ["budget", /\b(?:project|cost)[\s_-]*(?:budget|cost breakdown|costs? breakdown)|\bbudget\b|\bcost breakdown/i],
  ["cash_flow", /\bcash[\s_-]*flow[\s_-]*(?:forecast|projection)|\bfinancial[\s_-]*(?:forecast|projections?)/i],
  ["project_plan", /\b(?:project|work)[\s_-]*(?:plan|proposal)|\bworkplan\b|\bmilestone[\s_-]*(?:table|plan)|\bgantt\b/i],
  ["cv", /\bcvs?\b|\bcurricul(?:um|a) vitae|\bresumes?\b|\bbiograph(?:y|ies) of (?:the )?team/i],
  ["letter_of_support", /\bletters? of (?:support|intent|commitment)|\bpartner letters?/i],
];

function kindsIn(text: string): ApplicationDocumentKind[] {
  return KIND_WORDING.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

/** Kinds a business holds, from each document's Data Vault category, or its file name. */
export function documentKindsHeld(documents: Array<{ name?: string | null; category?: string | null }>): ApplicationDocumentKind[] {
  const held = new Set<ApplicationDocumentKind>();
  for (const document of documents) {
    const fromCategory = document.category ? KIND_BY_CATEGORY[document.category] : undefined;
    if (fromCategory) held.add(fromCategory);
    // A file named "Acme-Pitch-Deck.pdf" is a pitch deck, whatever its category says.
    for (const kind of kindsIn(String(document.name ?? "").replace(/\.[a-z0-9]+$/i, ""))) held.add(kind);
  }
  return [...held];
}

/**
 * Kinds an application asks for: from the funder-page reading's document list when there is one,
 * and from the grant's own wording where it says the document is needed.
 */
export function documentKindsAsked(input: { fundersDocumentList?: string | null; text?: string | null }): ApplicationDocumentKind[] {
  const asked = new Set<ApplicationDocumentKind>(kindsIn(String(input.fundersDocumentList ?? "")));
  // In free text, only count a document named alongside a request for it, so "help with your
  // business plan" or "accounts" in passing do not count.
  const text = String(input.text ?? "");
  for (const sentence of text.split(/(?<=[.!?;])\s+/)) {
    if (!/\b(submit|upload|provide|include|attach|send|required?|must (?:have|supply)|ask(?:s|ed)? for|along with|together with|with your)\b/i.test(sentence)) continue;
    for (const kind of kindsIn(sentence)) asked.add(kind);
  }
  return [...asked];
}

/** The funder-page reading's document list, from a grant's extracted criteria. */
export function fundersDocumentList(extractedCriteria: unknown): string | null {
  const value = (extractedCriteria as { fitReading?: { terms?: { documents?: { value?: unknown } } } } | null)?.fitReading?.terms?.documents?.value;
  return typeof value === "string" && value.trim() && value !== "not_specified" ? value : null;
}

/** "pitch deck", "pitch deck and business plan", "pitch deck, accounts and team CVs". */
export function listKinds(kinds: ApplicationDocumentKind[]): string {
  const labels = kinds.map((kind) => DOCUMENT_KIND_LABELS[kind]);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** How much the application asks for, as the funder's page states it. */
export type ApplicationShape = {
  questions?: number;
  wordLimit?: number;
  pages?: number;
  stages?: number;
  interview?: "required" | "possible";
};

/** The application's shape from a grant's extracted criteria (the funder-page reading's terms). */
export function applicationShape(extractedCriteria: unknown): ApplicationShape | null {
  const terms = (extractedCriteria as { fitReading?: { terms?: Record<string, { count?: unknown; kind?: unknown } | undefined> } } | null)?.fitReading?.terms;
  return applicationShapeFromTerms(terms);
}

export function applicationShapeFromTerms(terms: Record<string, { count?: unknown; kind?: unknown } | undefined> | null | undefined): ApplicationShape | null {
  if (!terms) return null;
  const count = (key: string) => {
    const value = Number(terms[key]?.count);
    return Number.isInteger(value) && value > 0 ? value : undefined;
  };
  const kind = terms.interview?.kind;
  const shape: ApplicationShape = {
    questions: count("questions"),
    wordLimit: count("wordLimit"),
    pages: count("pages"),
    stages: count("stages"),
    interview: kind === "required" || kind === "possible" ? kind : undefined,
  };
  return Object.values(shape).some((value) => value !== undefined) ? shape : null;
}

/** "2 stages · 10 questions (400 words each) · 12-page form · interview". */
export function describeApplication(shape: ApplicationShape | null | undefined): string | null {
  if (!shape) return null;
  const parts = [
    shape.stages && shape.stages > 1 ? `${shape.stages} stages` : null,
    shape.questions ? `${shape.questions} question${shape.questions === 1 ? "" : "s"}${shape.wordLimit && shape.wordLimit < 1000 ? ` (${shape.wordLimit} words each)` : ""}` : null,
    !shape.questions && shape.wordLimit ? `${shape.wordLimit.toLocaleString("en-GB")}-word limit` : null,
    shape.pages ? `${shape.pages}-page form` : null,
    shape.interview === "required" ? "interview" : shape.interview === "possible" ? "possible interview" : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
