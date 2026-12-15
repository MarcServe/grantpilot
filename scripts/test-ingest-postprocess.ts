import assert from "node:assert/strict";
import { existingGrantNeedsPostprocess } from "../lib/grants-ingest";

const held = {
  id: "g1", name: "Smart Grants", funder: "Innovate UK", eligibility: "UK SMEs", description: "R&D funding",
  objectives: null, sectors: ["Technology", "Health"], applicantTypes: ["SME"], regions: ["UK"],
  applicationUrl: "https://apply-for-innovation-funding.service.gov.uk/competition/1", url_status: "live",
};

// Seen again by a sync, nothing it uses changed: no new embedding or link check, so no background run.
assert.equal(existingGrantNeedsPostprocess(held, { ...held, deadline: "2027-01-01", updatedAt: "now" }), false);
// Same lists in another order, spacing or empty vs missing: still unchanged.
assert.equal(existingGrantNeedsPostprocess(held, { ...held, sectors: ["Health", "Technology"], name: " Smart Grants " }), false);
assert.equal(existingGrantNeedsPostprocess({ ...held, objectives: null }, { objectives: "" }), false);
// A change to what the embedding reads, or a new link: redo it.
assert.equal(existingGrantNeedsPostprocess(held, { ...held, description: "New round for R&D" }), true);
assert.equal(existingGrantNeedsPostprocess(held, { ...held, applicationUrl: "https://example.org/new" }), true);
assert.equal(existingGrantNeedsPostprocess(held, { ...held, regions: ["England"] }), true);
// A link never checked: do it once.
assert.equal(existingGrantNeedsPostprocess({ ...held, url_status: null }, { ...held }), true);
// An update that only fills a deadline (a weaker listing matched a stronger record): nothing to redo.
assert.equal(existingGrantNeedsPostprocess(held, { deadline: "2027-02-01" }), false);

console.log("ingest postprocess: ok");
