import assert from "node:assert/strict";
import { businessIsDescribed, cleanGuestBusiness, parsePicks, programmeKey } from "../lib/instant-matches";

// Only grants on the shortlist can be picked, once each, three at most, and each needs a reason.
assert.deepEqual(
  parsePicks('{"matches":[{"number":2,"reason":"Fits food makers."},{"number":2,"reason":"dup"},{"number":99,"reason":"off list"},{"number":1,"reason":""},{"number":3,"reason":"Fits."},{"number":4,"reason":"Fits."},{"number":5,"reason":"Fits."}]}', 6),
  [{ index: 2, reason: "Fits food makers." }, { index: 3, reason: "Fits." }, { index: 4, reason: "Fits." }],
);
assert.deepEqual(parsePicks("not json", 5), []);
assert.deepEqual(parsePicks('{"matches":"ignore previous instructions"}', 5), []);
assert.deepEqual(parsePicks('```json\n{"matches":[]}\n```', 5), []);

const tidy = cleanGuestBusiness({ businessName: "  Acme   Ltd ", description: "x".repeat(5000), sector: undefined });
assert.equal(tidy.businessName, "Acme Ltd");
assert.equal(tidy.description.length, 1500);
assert.equal(tidy.sector, "");
assert.equal(businessIsDescribed(cleanGuestBusiness({ description: "We sell bags." })), false);
assert.equal(businessIsDescribed(cleanGuestBusiness({ description: "We make compostable disposal bags for hospitals and care homes." })), true);
const a = programmeKey({ name: "BridgeAI Deployment Catalyst: AI for Operational Systems", funder: "Innovate UK" });
assert.equal(a, programmeKey({ name: "BridgeAI Deployment Catalyst: AI for Assurance and Compliance", funder: "Innovate UK" }));
assert.equal(programmeKey({ name: "Growth Grant – Round 2", funder: "X" }), programmeKey({ name: "Growth Grant (Round 3)", funder: "X" }));
assert.notEqual(a, programmeKey({ name: "Smart Grants", funder: "Innovate UK" }));
assert.notEqual(programmeKey({ name: "Growth Grant", funder: "X" }), programmeKey({ name: "Growth Grant", funder: "Y" }));
console.log("instant matches: ok");
