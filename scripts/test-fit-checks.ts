import assert from "node:assert/strict";
import { deriveFitChecks, isGenericProgrammeName, localMatch, pickTopMatches } from "../lib/fit-checks";

const profile = { location: "Bristol, UK", region: "South West", fundingMin: 50000, fundingMax: 100000 };
const openGrant = {
  amount: 60000,
  regions: ["UK"],
  eligibility: "Open to UK SMEs developing new products.",
  description: "Supports product development.",
  opportunityType: "grant",
};

const clean = deriveFitChecks({ profile, grant: openGrant, missing: [], score: 88, scoringSource: "openai" });
assert.equal(clean.company.status, "met");
assert.equal(clean.funding.status, "met");
assert.equal(clean.terms.status, "met");
assert.equal(clean.metCount, 3);
assert.equal(clean.local, false, "A UK-wide grant is not a local match.");

const notAssessed = deriveFitChecks({ profile, grant: openGrant, missing: [], score: 70, scoringSource: "intelligence" });
assert.equal(notAssessed.company.status, "check", "Company fit is not claimed before the full assessment.");

const small = deriveFitChecks({ profile, grant: { ...openGrant, amount: 1000 }, missing: [], score: 60, scoringSource: "openai" });
assert.equal(small.funding.status, "fail");
assert.equal(small.funding.reason, "£49k funding gap");

const unknownAward = deriveFitChecks({ profile, grant: { ...openGrant, amount: null }, missing: [], score: 60, scoringSource: "openai" });
assert.equal(unknownAward.funding.status, "check");
assert.equal(unknownAward.funding.reason, "Award amount to confirm");

const noTarget = deriveFitChecks({ profile: { location: "Bristol" }, grant: openGrant, missing: [], score: 60, scoringSource: "openai" });
assert.equal(noTarget.funding.reason, "Add your funding target");

const wrongType = deriveFitChecks({
  profile,
  grant: openGrant,
  missing: ["Applicant type mismatch: Requires charity / non-profit"],
  score: 25,
  scoringSource: "openai",
});
assert.equal(wrongType.company.status, "fail");
assert.equal(wrongType.company.reason, "Not open to your type of organisation");

const wrongRegion = deriveFitChecks({ profile, grant: openGrant, missing: ["Region mismatch with company location"], score: 20, scoringSource: "openai" });
assert.equal(wrongRegion.company.reason, "Outside the grant's area");

const toConfirm = deriveFitChecks({
  profile,
  grant: openGrant,
  missing: ["Company registration age not provided", "Revenue data minimal and unclear"],
  score: 70,
  scoringSource: "openai",
});
assert.equal(toConfirm.company.status, "check");
assert.equal(toConfirm.company.reason, "2 company rules to confirm");

const matchFunded = deriveFitChecks({
  profile,
  grant: { ...openGrant, eligibility: "Applicants must provide 50% match funding." },
  missing: [],
  score: 70,
  scoringSource: "openai",
});
assert.equal(matchFunded.terms.status, "check");
assert.equal(matchFunded.terms.reason, "Match funding required");

const cannotMatch = deriveFitChecks({
  profile: { ...profile, coFundingCapacity: "None" },
  grant: { ...openGrant, eligibility: "Applicants must provide 50% match funding." },
  missing: [],
  score: 70,
  scoringSource: "openai",
});
assert.equal(cannotMatch.terms.status, "fail");

const loan = deriveFitChecks({ profile, grant: { ...openGrant, opportunityType: "loan" }, missing: [], score: 70, scoringSource: "openai" });
assert.equal(loan.terms.reason, "Repayable: check rate and security");

assert.equal(localMatch(profile, { regions: ["Bristol", "United Kingdom"] }), "Bristol");
assert.equal(localMatch(profile, { regions: ["England"] }), null, "A country is not a local area.");
assert.equal(localMatch(profile, { regions: ["Greater Manchester"] }), null);
assert.equal(localMatch({ location: "UK" }, { regions: ["UK"] }), null);

const candidate = (grantId: string, score: number, minutes: number | null, local = false, companyFail = false) => ({
  grantId,
  score,
  minutes,
  fitChecks: { company: { status: companyFail ? ("fail" as const) : ("met" as const), reason: "" }, local, metCount: 1 },
});
const picks = pickTopMatches([
  candidate("fit", 90, 240),
  candidate("quick", 70, 20),
  candidate("local", 75, 120, true),
  candidate("other", 80, 300),
  candidate("excluded", 99, 5, false, true),
]);
assert.deepEqual(
  picks.map((pick) => [pick.kind, pick.grant.grantId]),
  [["quickest", "quick"], ["local", "local"], ["fit", "fit"]],
  "Top three are the quickest, the best local and the best fit, and never a company fail.",
);

const noLocal = pickTopMatches([candidate("a", 90, 240), candidate("b", 70, 20), candidate("c", 80, 300)]);
assert.deepEqual(
  noLocal.map((pick) => [pick.kind, pick.grant.grantId]),
  [["quickest", "b"], ["fit", "a"], ["also", "c"]],
  "With no local grant the third slot goes to the next best fit.",
);
assert.deepEqual(pickTopMatches([]), []);
assert.equal(pickTopMatches([candidate("only", 60, 30)]).length, 1);

const sameTime = pickTopMatches([candidate("a", 90, 75), candidate("b", 80, 75)]);
assert.deepEqual(
  sameTime.map((pick) => pick.kind),
  ["fit", "also"],
  "No grant is called quickest when it is no quicker than the best fit.",
);

assert.equal(isGenericProgrammeName("Innovate UK Competitions", "Innovate UK"), true);
assert.equal(isGenericProgrammeName("Funding opportunities", "UKRI"), true);
assert.equal(isGenericProgrammeName("Digital Growth Grant", "Barclays Eagle Labs"), false);
assert.equal(isGenericProgrammeName("Innovate UK Smart Grants", "Innovate UK"), false);

console.log("fit check tests passed");
