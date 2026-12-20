import assert from "node:assert/strict";
import { bestDocumentMatch, cleanLabel, customDocumentsReady, documentDisplayName, documentMatchScore, documentWords, rankDocuments } from "../lib/custom-documents";

// Labels: trimmed, single-spaced, capped; empty is none.
assert.equal(cleanLabel("  Letter   of support  "), "Letter of support");
assert.equal(cleanLabel(""), null);
assert.equal(cleanLabel(null), null);
assert.equal(cleanLabel("x".repeat(200))?.length, 120);

// Words: small words, punctuation, file extensions and plurals don't count.
assert.deepEqual(documentWords("Letter of support from the Council.pdf"), ["letter", "support", "council"]);
assert.deepEqual(documentWords("Letters of Support"), ["letter", "support"]);
assert.deepEqual(documentWords("Business"), ["business"], "short words keep their s");

// Matching needs two shared words.
assert.ok(documentMatchScore("Letter of support", "Letter of support from Bristol City Council") >= 2);
assert.equal(documentMatchScore("Business plan", "Marketing plan"), 0, "one shared word is not a match");
assert.equal(documentMatchScore("Business plan", "Support letter"), 0);
assert.equal(documentMatchScore("Plan", "Business plan"), 0, "a one-word title never matches on its own");
assert.ok(documentMatchScore("Landlord consent", "Signed landlord's consent letter.pdf") >= 2);

const documents = [
  { id: "d1", name: "scan_0042.pdf", label: "Letter of support from Bristol City Council", createdAt: "2026-12-01T10:00:00Z" },
  { id: "d2", name: "Business plan 2026.docx", label: null, createdAt: "2026-12-10T10:00:00Z" },
  { id: "d3", name: "accounts.pdf", label: "Filed accounts 2025", createdAt: "2026-12-15T10:00:00Z" },
];
// Labels are matched first, so a scanned file named "scan_0042" is still found.
assert.equal(bestDocumentMatch("Letter of support from the local council", documents)?.id, "d1");
assert.equal(bestDocumentMatch("Business plan", documents)?.id, "d2", "the file name counts too");
assert.equal(bestDocumentMatch("Ethics approval", documents), null);
// The picker puts the best match first, then the newest.
assert.deepEqual(rankDocuments("Letter of support", documents).map((doc) => doc.id), ["d1", "d3", "d2"]);
assert.equal(documentDisplayName(documents[0]), "Letter of support from Bristol City Council");
assert.equal(documentDisplayName(documents[1]), "Business plan 2026.docx");

// Ready: ticked or linked.
assert.equal(
  customDocumentsReady([
    { status: "have", documentId: null },
    { status: "needed", documentId: "d1" },
    { status: "needed", documentId: null },
  ]),
  2,
);
console.log("custom documents: ok");
