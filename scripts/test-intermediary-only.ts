import assert from "node:assert/strict";
import { getApplicantTypeGate, intermediaryOnlyGroups } from "../lib/eligibility-hard-gates";

// The case that reached a business's top matches: tagged "SME, Startup" at ingestion, but the
// funder's sentence names accelerators as the applicant.
const digitalGrowth = "Regional tech accelerators supporting digital businesses across the UK.";
assert.deepEqual(intermediaryOnlyGroups(digitalGrowth), ["accelerator or incubator"]);
const gate = getApplicantTypeGate("Limited company", { eligibility: digitalGrowth, applicantTypes: ["SME", "Startup"] });
assert.equal(gate?.profileMatches, false);
assert.match(gate?.reason ?? "", /accelerator/);
assert.equal(getApplicantTypeGate("Tech accelerator, limited company", { eligibility: digitalGrowth, applicantTypes: ["SME"] })?.profileMatches, true);

const restricted: Array<[string, string]> = [
  ["Applicants must be a UK university or research organisation.", "university or research organisation"],
  ["Open to local authorities in England.", "local authority or public body"],
  ["Local authorities delivering support to small businesses in their area.", "local authority or public body"],
  ["Applications are invited from growth hubs working with SMEs.", "business support or delivery organisation"],
  ["Fund managers investing in early-stage companies.", "fund manager or lender"],
  ["Available only to registered housing associations.", "housing association"],
];
for (const [text, group] of restricted) assert.ok(intermediaryOnlyGroups(text).includes(group), text);

// Open to businesses: an intermediary is mentioned, but not as the only applicant.
for (const open of [
  "Open to UK start-ups and SMEs developing scalable technology products.",
  "Businesses must partner with a UK university.",
  "UK registered businesses can apply. Universities may join as partners.",
  "Universities and businesses can apply.",
  "SMEs based in the council area of Leeds.",
  "Open to SMEs that have completed an accelerator programme.",
  "For companies working with local authorities on net zero.",
  "Graduates of our accelerator are eligible for follow-on funding.",
  "Projects must be led by a business; research organisations can be partners.",
  "",
]) assert.deepEqual(intermediaryOnlyGroups(open), [], open);
console.log("intermediary-only grants: ok");
