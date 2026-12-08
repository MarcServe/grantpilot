import assert from "node:assert/strict";
import { collapseDigestDuplicates, collapseDuplicates, fundersCompatible, groupDuplicates, preferredRecord, sameScheme } from "../lib/grant-duplicates";

const g = (name: string, funder: string, deadline: string | null, extra: Record<string, unknown> = {}) => ({ name, funder, deadline, ...extra });

// Seen in the catalogue: one scheme, several records.
const same: Array<[ReturnType<typeof g>, ReturnType<typeof g>]> = [
  [g("UK-Singapore CRD 2026", "Innovate UK", "2026-12-16"), g("UK-Singapore CRD 2026", "Innovate UK, part of UK Research and Innovation", "2026-12-16")],
  [g("PhotonQBoost - OC#2 2026 for Pilots", "PhotonQBoost Programme", "2027-01-19"), g("PhotonQBoost - OC#2 2026 for Pilots", "PhotonQBoost", "2027-01-19")],
  [g("GSMA Innovation Fund for AI-Enabled Financial Health", "GSMA", "2026-12-17"), g("GSMA Innovation Fund for AI-Enabled Financial Health", "GSMA (Mobile for Development)", "2026-12-17")],
  [g("MRC Impact Acceleration Awards", "Medical Research Council", "2027-03-10"), g("MRC Impact Acceleration Awards", "UK Research and Innovation (UKRI)", "2027-03-10")],
  [g("Interledger Digital Financial Services Grant 2027", "Interledger Foundation", "2026-12-11"), g("Interledger Digital Financial Services Grant 2027", "Interledger Foundation", "2026-12-12")],
  [g("Eureka collaborative R&D: Globalstars Japan 2027", "Innovate UK", "2027-01-20"), g("Eureka Collaborative R&D: Globalstars Japan 2027", "Innovate UK", "2027-01-20")],
  [g("Life Sciences Innovative Manufacturing Fund (LSIMF)", "Department for Science, Innovation and Technology", "2030-03-31"), g("Life Sciences Innovative Manufacturing Fund (LSIMF)", "UK Government", "2030-03-31")],
];
for (const [a, b] of same) assert.ok(sameScheme(a, b), `${a.name} / ${a.funder} vs ${b.funder}`);

// Not the same scheme.
const different: Array<[ReturnType<typeof g>, ReturnType<typeof g>]> = [
  [g("Kickstart Grant", "Bristol City Council", "2027-01-31"), g("Kickstart Grant", "Leeds City Council", "2027-01-31")],
  [g("Small Business Grant", "Cornwall Council", null), g("Small Business Grant", "Cornwall Council", null)], // too generic to merge on
  [g("Energy Catalyst Round 12", "Innovate UK", "2027-04-16"), g("Energy Catalyst Round 13", "Innovate UK", "2027-04-16")],
  [g("MRC Proof of Concept: Stage One", "Medical Research Council", "2027-03-17"), g("MRC Proof of Concept: Stage Two", "Medical Research Council", "2027-03-03")],
  [g("UK-Singapore CRD 2026", "Innovate UK", "2026-12-16"), g("UK-Netherlands Co-Innovation for Quantum Technology 2026", "Innovate UK", "2026-12-16")],
];
for (const [a, b] of different) assert.ok(!sameScheme(a, b, { anyDeadline: true }), `${a.name} (${a.funder}) vs ${b.name} (${b.funder})`);

// Dates far apart: separate records (a second round must not be merged away at ingestion), but
// one card for a business when the title is identical.
const r1 = g("Innovate UK Smart Grants", "Innovate UK", "2026-12-15");
const r2 = g("Innovate UK Smart Grants", "Innovate UK", "2026-12-31");
assert.equal(sameScheme(r1, r2), false);
assert.equal(sameScheme(r1, r2, { anyDeadline: true }), true);

assert.ok(fundersCompatible("Innovate UK", "Medical Research Council"));
assert.ok(!fundersCompatible("Bristol City Council", "Leeds City Council"));
assert.ok(fundersCompatible(null, "Anyone"));

// The record kept: the one with the funder's own link, then the soonest close.
const weak = g("UK-Singapore CRD 2026", "Innovate UK", "2026-12-16", { id: "weak", applicationUrl: "https://grantup.co.uk/x" });
const strong = g("UK-Singapore CRD 2026", "Innovate UK, part of UKRI", "2026-12-16", { id: "strong", applicationUrl: "https://apply-for-innovation-funding.service.gov.uk/competition/2299/overview" });
assert.equal((preferredRecord([weak, strong]) as unknown as { id: string }).id, "strong");
const early = g("EIC Accelerator", "European Innovation Council", "2026-12-31", { id: "early" });
const late = g("EIC Accelerator", "European Commission", "2027-11-04", { id: "late" });
assert.equal((preferredRecord([late, early]) as unknown as { id: string }).id, "early");

// Collapsing keeps order and one record per scheme.
const list = [g("A unique scheme name", "X", "2027-01-01"), same[0][0], same[0][1], r1, r2];
const collapsed = collapseDuplicates(list);
assert.equal(collapsed.length, 3);
assert.equal(collapsed[0].name, "A unique scheme name");
assert.equal(groupDuplicates(list).length, 4, "without anyDeadline the two Smart Grants dates stay apart");

// Digest lines keep the copy the business scores highest on.
const lines = collapseDigestDuplicates([
  { grantId: "1", grantName: "Eureka collaborative R&D: Globalstars Japan 2027", funder: "Innovate UK", deadline: "2027-01-20", score: 72 },
  { grantId: "2", grantName: "Eureka Collaborative R&D: Globalstars Japan 2027", funder: "Innovate UK", deadline: "2027-01-20", score: 84 },
  { grantId: "3", grantName: "Youth Jobs Grant", funder: "DWP", deadline: "2028-11-01", score: 80 },
]);
assert.deepEqual(lines.map((line) => line.grantId), ["2", "3"]);
console.log("grant duplicates: ok");
