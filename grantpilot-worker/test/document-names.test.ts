import assert from "node:assert/strict";
import { documentMatchScore } from "../src/document-names.js";
import { matchDocumentsToRequirements } from "../src/required-attachments.js";

assert.ok(documentMatchScore("Letter of support", "Letter of support from Bristol City Council") >= 2);
assert.equal(documentMatchScore("Business plan", "Support letter"), 0);
assert.equal(documentMatchScore("Business plan", "Marketing plan"), 0, "one shared word alone is not a match");

const documents = [
  { id: "a", name: "deck.pdf", url: "https://x/deck.pdf", type: "application/pdf", size: 1, category: "pitch_deck", label: null },
  { id: "b", name: "scan_0042.pdf", url: "https://x/scan.pdf", type: "application/pdf", size: 1, category: "other", label: "Letter of support from Bristol City Council" },
  { id: "c", name: "Business plan 2026.pdf", url: "https://x/plan.pdf", type: "application/pdf", size: 1, category: "business_plan", label: null },
];
const matched = matchDocumentsToRequirements(
  [
    { kind: "document", label: "Letter of support", categoryHint: "other" },
    { kind: "document", label: "Business plan", categoryHint: "business_plan" },
  ],
  documents,
);
assert.equal(documents[matched[0].documentIndex].id, "b", "the labelled letter, not the first PDF");
assert.equal(documents[matched[1].documentIndex].id, "c");
// Without a label match, the category still decides, as before.
const byCategory = matchDocumentsToRequirements([{ kind: "document", label: "Pitch deck upload", categoryHint: "pitch_deck" }], documents);
assert.equal(documents[byCategory[0].documentIndex].id, "a");
console.log("worker document names: ok");
