import assert from "node:assert/strict";
import { classifyRule, deriveFitAreas, fitItemKey, FIT_AREAS, profileHref, rollUp, sameCriterion } from "../lib/fit-areas";
import type { FitChecks } from "../lib/fit-checks";

assert.equal(FIT_AREAS.length, 12);

// Real rule wording from the catalogue, and the area each belongs to.
const expected: Array<[string, string]> = [
  ["Applicant must be based in the UK", "G01"],
  ["Company must be UK-registered", "G01"],
  ["Applicant types: SME, Charity, Social Enterprise", "G01"],
  ["Applicant must be aged 18-30", "G01"],
  ["Businesses located and trading in Tees Valley", "G02"],
  ["Applicant must be an SME", "G02"],
  ["Sector: Retail", "G02"],
  ["No outstanding payments or compliance issues with Innovate UK or UKRI", "G03"],
  ["No previously submitted application reuse", "G10"],
  ["Project must start at Technology Readiness Level (TRL) between 1 and 3", "G04"],
  ["Clinical trial not allowed", "G04"],
  ["No subcontractors allowed", "G04"],
  ["Project costs must be between £100,000 and £500,000", "G05"],
  ["Personal guarantee required from directors", "G06"],
  ["Match funding of 50% of project costs is required", "G07"],
  ["Grant is paid in arrears on evidence of spend", "G07"],
  ["Project must start by 2027-01-01 and finish by 2027-12-31", "G08"],
  ["Project duration must be between 9 and 12 months", "G08"],
  ["Minimum monthly revenue of £5,000", "G09"],
  ["One application per SME", "G10"],
  ["6% fixed interest rate", "G11"],
  ["Quarterly monitoring and reporting is required", "G11"],
  ["Growth potential", "G02"],
];
for (const [rule, area] of expected) assert.equal(classifyRule(rule), area, rule);

assert.ok(sameCriterion("Applicant must be based in the UK", "Based in the UK"));
assert.ok(!sameCriterion("Project must start at TRL between 1 and 3", "Based in the UK"));

// Roll-up follows the matrix: fail beats unresolved, unresolved beats pass, nothing held is unresolved.
assert.equal(rollUp([{ label: "a", status: "pass", how: "none" }, { label: "b", status: "fail", how: "none" }, { label: "c", status: "unknown", how: "none" }]), "fail");
assert.equal(rollUp([{ label: "a", status: "pass", how: "none" }, { label: "b", status: "unknown", how: "none" }]), "unknown");
assert.equal(rollUp([{ label: "a", status: "pass", how: "none" }, { label: "b", status: "na", how: "none" }]), "pass");
assert.equal(rollUp([{ label: "a", status: "na", how: "none" }]), "na");
assert.equal(rollUp([]), "unknown");
assert.equal(rollUp([], false), "na");

const checks = (overrides: Partial<Record<string, "met" | "check" | "fail">> = {}): FitChecks => {
  const status = (label: string) => overrides[label] ?? "met";
  return {
    company: { status: "met", reason: "" },
    funding: { status: "met", reason: "" },
    terms: { status: "met", reason: "" },
    metCount: 3,
    local: false,
    localArea: null,
    matchedPurpose: null,
    repayable: false,
    keyItems: ["Area served", "Organisation type", "Trading history", "Size and revenue", "Permitted spending", "Award covers target", "No match funding", "Not repayable", "Deadline open"].map((label) => ({ label, status: status(label) })),
  };
};
const area = (result: ReturnType<typeof deriveFitAreas>, id: string) => result.areas.find((item) => item.id === id)!;

// Everything supported and no specific rules: ready, with written confirmation still open.
const clean = deriveFitAreas({ checks: checks(), rules: [], exclusions: [], met: [], missing: [], repayable: false });
assert.equal(clean.decision, "ready");
assert.equal(area(clean, "G06").status, "na");
assert.equal(area(clean, "G09").status, "na");
assert.equal(area(clean, "G12").status, "unknown");
assert.equal(area(clean, "G03").status, "pass");
assert.equal(area(deriveFitAreas({ checks: null, rules: [], exclusions: [], met: [], missing: [], repayable: false }), "G03").status, "unknown", "an area with nothing held is unresolved, never assumed");
assert.equal(clean.areas.length, 12);

// A specific rule is never assumed to be met.
const withRule = deriveFitAreas({ checks: checks(), rules: ["Project must start at TRL between 1 and 3", "Applicant must be based in the UK"], exclusions: [], met: ["Based in the UK"], missing: [], repayable: false });
assert.equal(withRule.decision, "check");
assert.equal(area(withRule, "G04").status, "unknown");
assert.match(area(withRule, "G04").action?.text ?? "", /TRL/);
assert.equal(area(withRule, "G01").items.find((item) => item.rule)?.status, "pass", "a rule the scoring found met is supported");

// One failed check stops everything and leads the next actions.
const failed = deriveFitAreas({ checks: checks({ "Organisation type": "fail" }), rules: ["Applicant must be a university"], exclusions: [], met: [], missing: [], repayable: false });
assert.equal(failed.decision, "stop");
assert.equal(area(failed, "G01").status, "fail");
assert.match(failed.nextActions[0].text, /^Stops here/);
assert.ok(failed.nextActions.length <= 3);

// Repayable finance opens the security and affordability areas.
const loan = deriveFitAreas({ checks: checks(), rules: [], exclusions: [], met: [], missing: [], repayable: true });
assert.equal(area(loan, "G06").status, "unknown");
assert.equal(area(loan, "G09").status, "unknown");

// Exclusions land in checks and exclusions, unresolved, and duplicates are dropped.
const excluded = deriveFitAreas({ checks: null, rules: ["Applicant must be an SME", "Applicant must be an SME."], exclusions: ["Sole traders"], met: [], missing: [], repayable: false });
assert.equal(area(excluded, "G03").items[0].label, "Not open to: Sole traders");
assert.equal(area(excluded, "G03").status, "unknown");
assert.equal(area(excluded, "G02").items.length, 1);
const total = Object.values(excluded.counts).reduce((sum, value) => sum + value, 0);
assert.equal(total, 12);
// A published award size takes the funding check's status; a limit on project costs does not.
const sized = deriveFitAreas({ checks: checks(), rules: ["Funding up to £3 million", "Project costs must be between £100,000 and £500,000"], exclusions: [], met: [], missing: [], repayable: false });
assert.deepEqual(area(sized, "G05").items.filter((item) => item.rule).map((item) => item.status), ["pass", "unknown"]);
assert.match(area(sized, "G05").action?.text ?? "", /Project costs/);
// Seen on real grants: the same rule in two wordings is listed once, a rule that only restates
// the summary checks takes their status, and a rule with a real condition stays to check.
const real = deriveFitAreas({
  checks: checks(),
  rules: ["Applicant must be a UK business", "Open to UK businesses", "Applicant types: SME, Startup", "Regions: UK", "Includes startups and SMEs", "Applicant must be a regional tech accelerator", "UK registered businesses can apply", "Applicant must be a UK registered business"],
  exclusions: [], met: [], missing: [], repayable: false,
});
const g01 = area(real, "G01").items.filter((item) => item.rule);
assert.equal(g01.filter((item) => /UK business/i.test(item.rule!)).length, 1, "two wordings of one rule are listed once");
assert.equal(g01.find((item) => /accelerator/.test(item.rule!))?.status, "unknown");
assert.ok(g01.filter((item) => !/accelerator/.test(item.rule!)).every((item) => item.status === "pass"));
assert.equal(area(real, "G01").status, "unknown");
assert.match(real.nextActions[0].text, /regional tech accelerator/);
// The same generic rule does not pass when the summary check it restates has not.
const unsure = deriveFitAreas({ checks: checks({ "Organisation type": "check" }), rules: ["Open to UK businesses"], exclusions: [], met: [], missing: [], repayable: false });
assert.equal(area(unsure, "G01").items.find((item) => item.rule)?.status, "unknown");
// A stage condition is never met by association.
const stage = deriveFitAreas({ checks: checks(), rules: ["Applicant must be a start-up", "Includes startups and SMEs"], exclusions: [], met: [], missing: [], repayable: false });
assert.deepEqual(area(stage, "G02").items.filter((item) => item.rule).map((item) => item.status), ["unknown", "pass"]);
// Clearing the yellow checks: the user's own answer settles a rule the listing could not.
const trl = "Project must start at TRL between 1 and 3";
const open = deriveFitAreas({ checks: checks(), rules: [trl], exclusions: ["Sole traders"], met: [], missing: [], repayable: false });
assert.equal(open.decision, "check");
assert.equal(open.toAnswer, 2);
assert.equal(open.nextActions[0].how, "answer");
assert.ok(open.nextActions.some((action) => action.key === fitItemKey(trl)));
const yes = deriveFitAreas({ checks: checks(), rules: [trl], exclusions: ["Sole traders"], met: [], missing: [], repayable: false, answers: { [fitItemKey(trl)]: true, [fitItemKey("Sole traders")]: true } });
assert.equal(area(yes, "G04").status, "pass");
assert.equal(area(yes, "G03").status, "pass");
assert.equal(yes.decision, "ready");
assert.equal(yes.toAnswer, 0);
assert.ok(area(yes, "G04").items.find((item) => item.rule)?.answered);
const no = deriveFitAreas({ checks: checks(), rules: [trl], exclusions: [], met: [], missing: [], repayable: false, answers: { [fitItemKey(trl)]: false } });
assert.equal(no.decision, "stop");
assert.equal(no.nextActions[0].key, fitItemKey(trl), "a stop caused by the user's own answer can be changed");
// The same rule reworded keeps its answer; an answer never overrides a check that already passed.
assert.equal(fitItemKey("Project must start at TRL between 1 and 3."), fitItemKey("project must start at TRL between 1 and 3"));
const passed = deriveFitAreas({ checks: checks(), rules: ["Applicant must be based in the UK"], exclusions: [], met: ["Based in the UK"], missing: [], repayable: false, answers: { [fitItemKey("Applicant must be based in the UK")]: false } });
assert.equal(area(passed, "G01").status, "pass");
// A missing profile detail is a profile gap that points at the exact step and field.
const gap = deriveFitAreas({ checks: checks({ "Trading history": "check" }), rules: [], exclusions: [], met: [], missing: [], repayable: false, profile: { location: "Oxford" } });
assert.equal(gap.profileGaps, 1);
assert.equal(gap.nextActions[0].how, "profile");
assert.equal(gap.nextActions[0].profileStep, 1);
assert.equal(gap.nextActions[0].profileField, "tradingStartDate");
assert.equal(profileHref(1, "tradingStartDate", "g1"), "/profile?step=1&field=tradingStartDate&grantId=g1");
// When the profile already holds the detail, the business is asked instead of being sent back.
const full = { location: "Oxford", localAuthority: "Oxford City Council", legalStructure: "Limited company", tradingStartDate: "2024-01-05", employeeCount: 3, fundingPurposes: ["R&D"], coFundingCapacity: "Up to £10k" };
const asked = deriveFitAreas({ checks: checks({ "Area served": "check", "Organisation type": "check", "Trading history": "check" }), rules: [], exclusions: [], met: [], missing: [], repayable: false, profile: full });
assert.equal(asked.profileGaps, 0);
assert.equal(asked.toAnswer, 3);
const areaQuestion = area(asked, "G01").items.find((item) => item.label === "Area served")!;
assert.equal(areaQuestion.how, "answer");
assert.match(areaQuestion.question ?? "", /area this grant serves/);
// Answering it turns it green; the question does not disturb how generic funder rules are judged.
const answered = deriveFitAreas({ checks: checks({ "Area served": "check" }), rules: ["Open to UK businesses"], exclusions: [], met: [], missing: [], repayable: false, profile: full, answers: { [areaQuestion.key!]: true } });
assert.equal(area(answered, "G01").status, "pass");
// A check that failed on the evidence cannot be answered away.
const failedType = deriveFitAreas({ checks: checks({ "Organisation type": "fail" }), rules: [], exclusions: [], met: [], missing: [], repayable: false, profile: full, answers: { [fitItemKey("Your type of organisation is one this grant accepts")]: true } });
assert.equal(area(failedType, "G01").status, "fail");
console.log("fit areas: ok");
