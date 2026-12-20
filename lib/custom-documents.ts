/**
 * Documents a funder asks for in its own words ("Letter of support from the local council"):
 * naming them, and finding a document the business already has under a similar name.
 */

export const MAX_LABEL = 120;
export const MAX_TITLE = 160;
export const MAX_NOTE = 500;

/** A document label as saved: trimmed, single-spaced, at most 120 characters; null when empty. */
export function cleanLabel(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, MAX_LABEL) : null;
}

const SMALL_WORDS = new Set(["a", "an", "the", "of", "for", "from", "and", "to", "in", "on", "your", "our", "my", "with", "by", "or", "at", "pdf", "doc", "docx", "copy", "final", "v1", "v2"]);

/** The words that carry meaning: lower-case, no punctuation or file extension, no small words. */
export function documentWords(text: string): string[] {
  const words = String(text ?? "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 1 && !SMALL_WORDS.has(word))
    // "letters" and "letter" are the same document.
    .map((word) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
  return [...new Set(words)];
}

/**
 * How well two names describe the same document: the number of shared words, or 0 when they
 * don't match. A match needs two shared words, or both words of a two-word name.
 * "Letter of support" matches "Letter of support from Bristol City Council"; "Business plan"
 * does not match "Marketing plan"; one shared word on its own never matches.
 */
export function documentMatchScore(a: string, b: string): number {
  const first = documentWords(a);
  const second = documentWords(b);
  const shared = first.filter((word) => second.includes(word)).length;
  if (shared >= 2) return shared;
  return 0;
}

export type NamedDocument = { id: string; name: string; label?: string | null; createdAt?: string | null };

/** The document that best fits a title, by its label first, then its file name; null when none fits. */
export function bestDocumentMatch<T extends NamedDocument>(title: string, documents: T[]): T | null {
  let best: { doc: T; score: number } | null = null;
  for (const doc of documents) {
    const score = Math.max(doc.label ? documentMatchScore(title, doc.label) : 0, documentMatchScore(title, doc.name));
    if (score > 0 && (!best || score > best.score)) best = { doc, score };
  }
  return best?.doc ?? null;
}

/** Documents ordered for a picker: best matches for the title first, then newest. */
export function rankDocuments<T extends NamedDocument>(title: string, documents: T[]): T[] {
  const score = (doc: T) => Math.max(doc.label ? documentMatchScore(title, doc.label) : 0, documentMatchScore(title, doc.name));
  return [...documents].sort((a, b) => score(b) - score(a) || String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
}

/** What a document is called on screen: the business's own name for it, else the file name. */
export function documentDisplayName(doc: { name: string; label?: string | null }): string {
  return doc.label?.trim() || doc.name;
}

export type CustomDocument = { id: string; title: string; note: string | null; status: "needed" | "have"; documentId: string | null };

/** "Have it" means ticked or linked to an uploaded document. */
export function customDocumentsReady(items: Array<Pick<CustomDocument, "status" | "documentId">>): number {
  return items.filter((item) => item.status === "have" || item.documentId).length;
}
