import assert from "node:assert/strict";
import { AREA_PROOF, classifyRule, deriveFitAreas, findEarlierAnswer, locationRuleMet, fitItemKey, FIT_AREAS, profileHref, proofKey, rollUp, sameCriterion, WRITTEN_CONFIRMATION_KEY } from "../lib/fit-areas";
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
// Two gaps: trading history, and the date the money is needed by (phase 2).
assert.equal(gap.profileGaps, 2);
assert.equal(gap.nextActions[0].how, "profile");
assert.equal(gap.nextActions[0].profileStep, 1);
assert.equal(gap.nextActions[0].profileField, "tradingStartDate");
assert.equal(profileHref(1, "tradingStartDate", "g1"), "/profile?step=1&field=tradingStartDate&grantId=g1");
// When the profile already holds the detail, the business is asked instead of being sent back.
const full = { location: "Oxford", localAuthority: "Oxford City Council", legalStructure: "Limited company", tradingStartDate: "2024-01-05", employeeCount: 3, fundingPurposes: ["R&D"], coFundingCapacity: "Up to £10k", fundingNeededBy: "2027-12-31", personalGuarantee: "Would consider one", reimbursementReadiness: "Can pay upfront and reclaim" };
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
// Phase 2: the business's own terms screen the money areas.
const terms = (profile: Record<string, unknown>, grant: { deadline?: string; text?: string }, repayable = false) =>
  deriveFitAreas({ checks: checks(), rules: [], exclusions: [], met: [], missing: [], repayable, profile: { ...full, ...profile }, grant });
const g08 = (r: ReturnType<typeof deriveFitAreas>) => area(r, "G08").items.find((item) => /money|Closes|Ask the funder/.test(item.label))!;
// No date yet: a profile gap pointing at the field.
const noDate = terms({ fundingNeededBy: "" }, { deadline: "2027-01-20" });
assert.equal(g08(noDate).how, "profile");
assert.equal(g08(noDate).profileField, "fundingNeededBy");
// Closes after the date the money is needed: fails.
assert.equal(g08(terms({ fundingNeededBy: "2026-12-25" }, { deadline: "2027-01-20" })).status, "fail");
assert.equal(terms({ fundingNeededBy: "2026-12-25" }, { deadline: "2027-01-20" }).decision, "stop");
// Closes long before: time for a decision and payment.
assert.equal(g08(terms({ fundingNeededBy: "2027-09-01" }, { deadline: "2027-01-20" })).status, "pass");
// Closes shortly before: payment may come too late, so it stays to check.
assert.equal(g08(terms({ fundingNeededBy: "2027-02-10" }, { deadline: "2027-01-20" })).status, "unknown");

const g06 = (r: ReturnType<typeof deriveFitAreas>) => area(r, "G06");
// A grant (not repayable, no mention of a guarantee): the area does not apply.
assert.equal(g06(terms({ personalGuarantee: "No personal guarantee" }, { text: "Grants for SMEs." })).status, "na");
// A loan that asks for a guarantee, from a business that won't give one: fails.
assert.equal(g06(terms({ personalGuarantee: "No personal guarantee" }, { text: "Loans require a personal guarantee from directors." }, true)).status, "fail");
// The listing says none is needed: passes.
assert.equal(g06(terms({ personalGuarantee: "No personal guarantee" }, { text: "Unsecured loans with no personal guarantee." }, true)).items.some((item) => item.status === "pass"), true);
// Willing to consider one: passes.
assert.equal(g06(terms({ personalGuarantee: "Would consider one" }, { text: "Loans require a personal guarantee." }, true)).items[0].status, "pass");
// Not answered yet: a profile gap.
assert.equal(g06(terms({ personalGuarantee: "" }, { text: "Business loans of up to £25,000." }, true)).items[0].profileField, "personalGuarantee");

const g07cash = (r: ReturnType<typeof deriveFitAreas>) => area(r, "G07").items.find((item) => /after you spend/.test(item.label));
assert.equal(g07cash(terms({ reimbursementReadiness: "Needs advance payment" }, { text: "Grants are paid in arrears." }))?.status, "fail");
assert.equal(g07cash(terms({ reimbursementReadiness: "Can pay upfront and reclaim" }, { text: "You claim back eligible costs." }))?.status, "pass");
assert.equal(g07cash(terms({ reimbursementReadiness: "" }, { text: "Grants are paid in arrears." }))?.profileField, "reimbursementReadiness");
assert.equal(g07cash(terms({ reimbursementReadiness: "Needs advance payment" }, { text: "Grants paid up front." })), undefined, "only grants paid after spend are screened");
// Phase 3: a reading of the funder's page.
const reading = {
  version: 1, sourceUrl: "https://example.org", readAt: "2026-12-08T00:00:00Z",
  rules: [
    { area: "G01" as const, text: "Must be a UK research organisation", quote: "You must be based at a UK research organisation eligible for UKRI funding." },
    { area: "G08" as const, text: "Closes 9 December", quote: "Closing date : 9 December 2026, 4:00pm" },
    { area: "G10" as const, text: "Intent to Submit first", quote: "You must complete an Intent to Submit to be eligible to apply." },
    { area: "G04" as const, text: "No conference costs", quote: "We will not fund costs of attending international conferences.", exclusion: true },
  ],
  terms: {
    matchFunding: { value: "30%", percent: 30, quote: "You must contribute 30% of eligible project costs." },
    paymentTiming: { value: "In arrears", kind: "in_arrears", quote: "Grants are paid quarterly in arrears." },
    decisionTime: { value: "6 weeks", days: 42, quote: "We aim to make decisions within 6 weeks." },
    documents: { value: "Business plan", quote: "You will need a business plan and last year's accounts." },
  },
};
const withReading = deriveFitAreas({ checks: checks(), rules: [], exclusions: [], met: [], missing: [], repayable: false, profile: { ...full, coFundingCapacity: "Can contribute 10-25%", reimbursementReadiness: "Can pay upfront and reclaim", fundingNeededBy: "2027-03-01" }, grant: { deadline: "2026-12-09" }, reading });
// A rule about who can apply becomes a question; dates and application steps are information.
assert.equal(area(withReading, "G01").items.find((item) => item.rule?.startsWith("You must be based"))?.how, "answer");
assert.ok(area(withReading, "G08").items.some((item) => item.info && /Closing date/.test(item.rule ?? "")));
assert.ok(area(withReading, "G10").items.some((item) => item.info && /Intent to Submit/.test(item.rule ?? "")));
assert.ok(area(withReading, "G10").items.some((item) => item.info && /^Documents:/.test(item.label)));
// An exclusion is screened in checks and exclusions.
assert.ok(area(withReading, "G03").items.some((item) => item.exclusion && /conferences/.test(item.rule ?? "")));
// Match funding: 30% needed, the business can put in up to 25%.
assert.equal(area(withReading, "G07").items.find((item) => /30%/.test(item.label))?.status, "fail");
assert.equal(withReading.decision, "stop");
// The page's stated share replaces the listing-based "No match funding" check.
assert.ok(!area(withReading, "G07").items.some((item) => item.label === "No match funding"));
// Paid in arrears from the page, and the business can pay first.
assert.equal(area(withReading, "G07").items.find((item) => /after you spend/.test(item.label))?.status, "pass");
// The funder's 6-week decision time is used: closes 9 Dec, money needed 1 Mar (82 days) > 42 + 30.
assert.equal(area(withReading, "G08").items.find((item) => /Closes/.test(item.label))?.status, "pass");
// Information never changes an area's status on its own.
assert.equal(rollUp([{ label: "Closing date", status: "unknown", how: "none", info: true }, { label: "Deadline open", status: "pass", how: "none" }]), "pass");
assert.equal(rollUp([{ label: "Documents", status: "unknown", how: "none", info: true }]), "unknown");
// Phase 4: the company's record at Companies House.
const record = {
  number: "11487747", name: "ID8.AI LTD", status: "active", statusDetail: null, type: "Private limited Company", incorporatedOn: "2018-07-27",
  registeredOffice: "Buckland, Oxfordshire, SN7 8RG", sic: ["62012 Business and domestic software development"], accountsOverdue: false,
  confirmationStatementOverdue: true, warnings: ["Confirmation statement overdue"], url: "https://example.org", source: "page" as const,
};
const company = (profile: Record<string, unknown>, companyRecord: typeof record | null, rules: string[] = []) =>
  deriveFitAreas({ checks: checks(), rules, exclusions: [], met: [], missing: [], repayable: false, profile: { ...full, legalStructure: "Limited company", businessName: "ID8.AI Ltd", registrationNumber: "11487747", tradingStartDate: "", ...profile }, companyRecord });
const active = company({}, record);
assert.ok(area(active, "G01").items.some((item) => item.status === "pass" && /Active at Companies House: ID8.AI LTD/.test(item.label)));
assert.ok(!area(active, "G01").items.some((item) => /registered name/.test(item.label)), "Ltd and LTD are the same name");
assert.ok(area(active, "G02").items.some((item) => item.info && /Incorporated 27 Jul 2018/.test(item.label)));
assert.ok(area(active, "G03").items.some((item) => /confirmation statement overdue/.test(item.label) && item.status === "unknown"));
// A different registered name is flagged, with a link to fix it.
assert.equal(area(company({ businessName: "Biz Boosters" }, record), "G01").items.find((item) => /registered name/.test(item.label))?.profileField, "businessName");
// Dissolved: fails.
assert.equal(company({}, { ...record, status: "dissolved" }).decision, "stop");
// No number: a profile gap. Not found: a prompt to check the number.
assert.equal(area(company({ registrationNumber: "" }, null), "G01").items.find((item) => /registration number/.test(item.label))?.profileField, "registrationNumber");
assert.ok(area(company({}, null), "G01").items.some((item) => /could not find company 11487747/.test(item.label)));
// A sole trader is not looked up.
assert.ok(!area(company({ legalStructure: "Sole trader", registrationNumber: "" }, null), "G01").items.some((item) => /registration number/.test(item.label)));
// A trading-history rule is judged against the incorporation date.
const trading = company({}, record, ["Applicants must have been trading for at least 12 months"]);
assert.equal(area(trading, "G02").items.find((item) => /Needs 1 year of trading/.test(item.label))?.status, "pass");
const tooNew = company({}, { ...record, incorporatedOn: new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10) }, ["Businesses must have been established for two years"]);
assert.equal(area(tooNew, "G02").items.find((item) => /Needs 2 years of trading/.test(item.label))?.status, "fail");
// The business's own trading start date wins over incorporation.
const restarted = company({ tradingStartDate: new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10) }, record, ["Minimum of 3 years trading history"]);
assert.match(area(restarted, "G02").items.find((item) => /Needs 3 years/.test(item.label))?.label ?? "", /since you started trading/);
assert.equal(area(restarted, "G02").items.find((item) => /Needs 3 years/.test(item.label))?.status, "fail");
// Phase 5: proof and the funder's written confirmation.
const base5 = { checks: checks(), rules: [], exclusions: [], met: [], missing: [], repayable: false };
const plain = deriveFitAreas(base5);
assert.equal(area(plain, "G04").proof, AREA_PROOF.G04);
assert.equal(area(plain, "G04").proofHeld, false);
assert.equal(plain.toAnswer, 0, "the confirmation step is not counted as a question");
assert.equal(plain.decision, "ready");
// A proof tick is kept per area.
assert.equal(area(deriveFitAreas({ ...base5, answers: { [proofKey("G04")]: true } }), "G04").proofHeld, true);
// Written confirmation turns "ready" into "confirmed"; "not yet" never stops the grant.
const confirmedFit = deriveFitAreas({ ...base5, answers: { [WRITTEN_CONFIRMATION_KEY]: true } });
assert.equal(area(confirmedFit, "G12").status, "pass");
assert.equal(confirmedFit.decision, "confirmed");
assert.notEqual(deriveFitAreas({ ...base5, answers: { [WRITTEN_CONFIRMATION_KEY]: false } }).decision, "stop");
// Confirmation does not override a failure elsewhere.
assert.equal(deriveFitAreas({ ...base5, checks: checks({ "Organisation type": "fail" }), answers: { [WRITTEN_CONFIRMATION_KEY]: true } }).decision, "stop");
// The documents the funder's page lists become the application's proof.
const docs = deriveFitAreas({ ...base5, reading: { version: 1, sourceUrl: "u", readAt: "t", rules: [], terms: { documents: { value: "business plan, last year's accounts", quote: "You need a business plan and last year's accounts." } } } });
assert.match(area(docs, "G10").proof, /business plan, last year's accounts/);
console.log("fit areas: ok");

// --- Answers on other grants: an identical funder rule is settled, a similar one suggested ---
{
  const derive = deriveFitAreas;
  const keyOf = fitItemKey;
  const spending = "The grant can be used for equipment, software and staff costs for the project";
  const earlier = [
    { key: keyOf(spending), text: spending, ok: true, grantId: "g-sage", grantName: "Sage Impact Programme" },
    { key: "zzz", text: "Applicants must be based in Wales and trading for three years", ok: false, grantId: "g-wales", grantName: "Wales Fund" },
    { key: keyOf("What you want funding for is something this grant pays for"), text: "What you want funding for is something this grant pays for", ok: true, grantId: "g-sage", grantName: "Sage Impact Programme" },
  ];
  assert.deepEqual(findEarlierAnswer(keyOf(spending), spending, earlier), { ok: true, grantId: "g-sage", grantName: "Sage Impact Programme", exact: true });
  assert.equal(findEarlierAnswer("other", "The grant can be used for equipment, software and staff costs for the innovation project", earlier)?.exact, false, "near wording is a suggestion");
  assert.equal(findEarlierAnswer("other", "The grant cannot be used for marketing or travel costs", earlier), null);
  assert.equal(findEarlierAnswer("other", "Staff costs", earlier), null);
  // A question about "this grant" never carries to another grant.
  assert.equal(findEarlierAnswer(keyOf("What you want funding for is something this grant pays for"), null, earlier), null);

  const items = (result: ReturnType<typeof deriveFitAreas>) => result.areas.flatMap((area) => area.items);
  // Identical funder rule: settled by the earlier answer, and says where it came from.
  const same = items(derive({ checks: null, rules: [spending], exclusions: [], met: [], missing: [], repayable: false, earlierAnswers: earlier })).find((entry) => entry.rule === spending)!;
  assert.equal(same.status, "pass");
  assert.equal(same.answered, true);
  assert.equal(same.answeredOn, "Sage Impact Programme");
  // Near wording: suggested, still to check.
  const near = "The grant can be used for equipment, software and staff costs for the innovation project";
  const similar = items(derive({ checks: null, rules: [near], exclusions: [], met: [], missing: [], repayable: false, earlierAnswers: earlier })).find((entry) => entry.rule === near)!;
  assert.equal(similar.status, "unknown", "a suggestion is not counted");
  assert.equal(similar.suggestion?.grantName, "Sage Impact Programme");
  // This grant's own answer wins over an earlier one.
  const own = items(derive({ checks: null, rules: [spending], exclusions: [], met: [], missing: [], repayable: false, answers: { [keyOf(spending)]: false }, earlierAnswers: earlier })).find((entry) => entry.rule === spending)!;
  assert.equal(own.status, "fail");
  assert.equal(own.answeredOn, undefined);
  console.log("earlier answers: ok");
}

// --- Rules about where the business is are judged from the Business DNA ---
{
  const bristol = { location: "Bristol, UK" };
  assert.equal(locationRuleMet("Applicant must operate in UK or Europe", bristol), "Bristol, UK");
  assert.equal(locationRuleMet("Located in UK or Europe", bristol), "Bristol, UK");
  assert.equal(locationRuleMet("Businesses must be registered in the United Kingdom", bristol), "Bristol, UK");
  assert.equal(locationRuleMet("Applicants must be based in an EU member state", bristol), null, "the UK is not in the EU");
  assert.equal(locationRuleMet("Must be based in Scotland", bristol), null, "a narrower area is judged by the area check");
  assert.equal(locationRuleMet("Must be a UK-based SME with fewer than 50 staff", bristol), null, "other conditions need an answer");
  assert.equal(locationRuleMet("Applicant must operate in UK or Europe", { location: "Paris, France" }), null);
  const rule = "Applicant must operate in UK or Europe";
  const item = deriveFitAreas({ checks: null, rules: [rule], exclusions: [], met: [], missing: [], repayable: false, profile: bristol }).areas.flatMap((area) => area.items).find((entry) => entry.rule === rule)!;
  assert.equal(item.status, "pass");
  assert.equal(item.fromProfile, "Bristol, UK");
  console.log("location rules: ok");
}
