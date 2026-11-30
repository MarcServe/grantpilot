import assert from "node:assert/strict";
import { applyEligibilityScoreGuards } from "../lib/eligibility-score-guards";
import type { EligibilityResult } from "../lib/claude";

const profile = {
  location: "Bristol, UK",
  sector: "technology",
  fundingPurposes: ["prototype development", "product development"],
  employeeCount: null,
  annualRevenue: null,
  yearEstablished: null,
  businessType: "startup",
};

const strongBase: EligibilityResult = {
  decision: "likely_eligible",
  reason: "Strong fit.",
  confidence: 88,
  score: 88,
  summary: "Strong fit.",
  reasons: ["UK based", "Technology fit", "Prototype development fit"],
  alignment: ["Matches prototype development"],
  met: ["UK registered company", "Technology sector"],
  missing: ["Company registration age not provided", "Revenue data minimal and unclear"],
  winProbability: 82,
  evidenceStrength: "strong",
};

const broadGrant = {
  name: "Prototype Accelerator",
  eligibility: "Open to UK start-ups and SMEs developing scalable technology products.",
  description: "Supports prototype development and commercial validation.",
  objectives: "Help technology start-ups develop products.",
  applicantTypes: ["Startup", "SME"],
  sectors: ["Technology"],
  regions: ["UK"],
};

const guardedBroad = applyEligibilityScoreGuards(profile, broadGrant, strongBase);
assert.equal(
  guardedBroad.score,
  88,
  "Soft age/revenue profile warnings must not cap a high score when the grant has no explicit threshold."
);

const revenueGrant = {
  ...broadGrant,
  eligibility: "Open to UK technology SMEs with at least GBP 250,000 annual revenue.",
};
const guardedRevenue = applyEligibilityScoreGuards(profile, revenueGrant, strongBase);
assert.equal(
  guardedRevenue.score,
  60,
  "Missing revenue must cap confidence when the funder states an explicit revenue threshold."
);

const purposeMismatch = applyEligibilityScoreGuards(profile, {
  ...broadGrant,
  eligibility: "Open to UK heritage organisations preserving local archives.",
  description: "Supports conservation planning, cataloguing, and public heritage access.",
  objectives: "Fund heritage conservation and archive cataloguing projects.",
  sectors: ["Heritage"],
}, strongBase);
assert.equal(
  purposeMismatch.score,
  60,
  "Real sector/purpose mismatch should still cap the score."
);

const genericProfile = {
  ...profile,
  fundingPurposes: [],
};

const weakGenericHighScore = applyEligibilityScoreGuards(genericProfile, {
  name: "Good Local Business Award",
  eligibility: "Open to small businesses based in the UK.",
  description: "Recognises local trading businesses with a positive community story.",
  objectives: "Celebrate local business resilience and community contribution.",
  applicantTypes: ["Business", "SME"],
  sectors: [],
  regions: ["UK"],
}, {
  ...strongBase,
  score: 85,
  confidence: 85,
  reason: "Biz Boosters is a strong candidate because it is a UK SME.",
  summary: "Biz Boosters is a strong candidate because it is a UK SME.",
  reasons: ["UK based", "SME"],
  met: ["UK based", "SME"],
});
assert.equal(
  weakGenericHighScore.score,
  70,
  "Generic UK SME eligibility alone should not stay in Suggested without clear sector or funding-purpose alignment."
);

console.log("Eligibility score guard tests passed");

const researchResult = applyEligibilityScoreGuards({...profile, fundingPurposes: ["R&D"]}, {...broadGrant, description: "Supports research and experimental development."}, strongBase);
assert.ok(!researchResult.missing?.includes("Funding purpose does not clearly match the grant objectives"));

// ── Relevance rules added after users reported irrelevant matches ──
import { fundingGap } from "../lib/eligibility-score-guards";
import { getApplicantTypeGate } from "../lib/eligibility-hard-gates";
import { grantMatchesFunderLocations } from "../lib/constants";

const fundedProfile = { ...profile, fundingMin: 50000, fundingMax: 100000 };

assert.deepEqual(
  fundingGap(fundedProfile, { amount: 1000 }),
  { award: 1000, target: 50000, gap: 49000 },
  "A GBP 1,000 award against a GBP 50,000 target is a GBP 49,000 gap.",
);
assert.equal(fundingGap(fundedProfile, { amount: 75000 }), null, "An award that covers the target has no gap.");
assert.equal(fundingGap({ fundingMin: null }, { amount: 1000 }), null, "No funding target means no gap.");
assert.equal(
  fundingGap(fundedProfile, { amount: 2000, fundingValueType: "programme_total" }),
  null,
  "A whole-programme pot is not an applicant award.",
);

const tinyAward = applyEligibilityScoreGuards(fundedProfile, { ...broadGrant, amount: 1000 }, strongBase);
assert.equal(tinyAward.score, 60, "An award under a quarter of the funding target caps the score at 60.");
assert.ok((tinyAward.missing ?? []).some((item) => item.startsWith("Funding gap")));

const partAward = applyEligibilityScoreGuards(fundedProfile, { ...broadGrant, amount: 40000 }, strongBase);
assert.equal(partAward.score, 84, "An award below the funding target cannot be a Strong match.");

const fullAward = applyEligibilityScoreGuards(fundedProfile, { ...broadGrant, amount: 60000 }, strongBase);
assert.equal(fullAward.score, 88, "An award that covers the target keeps its score.");

const researchOnly = applyEligibilityScoreGuards(
  profile,
  { ...broadGrant, applicantTypes: ["Universities", "Research organisations"] },
  strongBase,
);
assert.equal(researchOnly.score, 25, "A call open only to universities and research organisations excludes a startup.");

assert.equal(
  getApplicantTypeGate("startup", { applicantTypes: ["Universities", "SMEs"] }),
  null,
  "A call that also names SMEs stays open to businesses.",
);
assert.equal(
  getApplicantTypeGate("startup", { applicantTypes: ["Community Interest Company"] })?.profileMatches,
  false,
  "A CIC-only fund is not open to an ordinary company.",
);
assert.equal(
  getApplicantTypeGate("startup sole trader", { applicantTypes: ["Individuals"] })?.profileMatches,
  true,
  "A sole trader can apply to a fund for individuals.",
);

assert.equal(
  grantMatchesFunderLocations([], ["UK"], { grantRegions: ["EU"] }),
  false,
  "A grant with no funder location but an EU-only region is not shown to a UK business.",
);
assert.equal(
  grantMatchesFunderLocations([], ["UK"], { grantRegions: ["England"] }),
  true,
  "A grant with no funder location but an English region is shown to a UK business.",
);
assert.equal(
  grantMatchesFunderLocations([], ["UK"], { grantRegions: ["Somewhere unrecognised"] }),
  true,
  "A grant whose location cannot be read stays visible; the region guard scores it.",
);
console.log("relevance rule tests passed");
