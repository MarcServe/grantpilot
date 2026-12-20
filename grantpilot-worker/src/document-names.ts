/**
 * Matching a form's requested attachment ("Letter of support") to a document the business named
 * itself ("Letter of support from Bristol City Council"). Kept in step with the app's
 * lib/custom-documents.ts: the same words count, and a match needs two shared words.
 */

const SMALL_WORDS = new Set(["a", "an", "the", "of", "for", "from", "and", "to", "in", "on", "your", "our", "my", "with", "by", "or", "at", "pdf", "doc", "docx", "copy", "final", "v1", "v2"]);

export function documentWords(text: string): string[] {
  const words = String(text ?? "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 1 && !SMALL_WORDS.has(word))
    .map((word) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
  return [...new Set(words)];
}

/** Shared meaningful words, or 0 when fewer than two are shared. */
export function documentMatchScore(a: string, b: string): number {
  const first = documentWords(a);
  const second = documentWords(b);
  const shared = first.filter((word) => second.includes(word)).length;
  return shared >= 2 ? shared : 0;
}
