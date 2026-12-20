import assert from "node:assert/strict";
import { grantTraits, suitsCircumstance, tallyCounts } from "../lib/blocker-counts";
import { isGovernmentFunder } from "../lib/government-funders";
import { checklistFor, detectCircumstances, statedTradingYears } from "../lib/circumstances";

const grant = (over: Record<string, string | null>) => ({
  name: "Test scheme",
  funder: "Somebody",
  opportunityType: "Grant",
  eligibility: "",
  description: "",
  objectives: "",
  ...over,
});

// A loan is never counted as needing no personal guarantee or no credit check.
const loan = grantTraits(grant({ opportunityType: "Loan", name: "Growth Loan" }));
assert.equal(loan.repayable, true);
assert.equal(loan.noPersonalGuarantee, false);
assert.equal(loan.noCreditCheck, false);
assert.equal(loan.route, "finance");

// A plain grant needs neither.
const plain = grantTraits(grant({ description: "Funding for small businesses to adopt new technology." }));
assert.equal(plain.repayable, false);
assert.equal(plain.noPersonalGuarantee, true);
assert.equal(plain.noCreditCheck, true);
assert.equal(plain.noMatchFunding, true);
assert.equal(plain.route, "grant");

// A funder-page reading overrides the listing.
const loanReadNoPg = grantTraits(grant({ opportunityType: "Loan" }), { personalGuarantee: { kind: "not_required" } });
assert.equal(loanReadNoPg.noPersonalGuarantee, true);
assert.equal(loanReadNoPg.noCreditCheck, false, "a loan still means a credit check");
const grantReadPg = grantTraits(grant({}), { personalGuarantee: { kind: "required" } });
assert.equal(grantReadPg.noPersonalGuarantee, false);
assert.equal(grantReadPg.noCreditCheck, false);
const matchRead = grantTraits(grant({ description: "No match funding needed." }), { matchFunding: { percent: 50 } });
assert.equal(matchRead.noMatchFunding, false, "the reading's 50% wins over the listing");
const matchReadZero = grantTraits(grant({ description: "Match funding of 30% is expected." }), { matchFunding: { percent: 0 } });
assert.equal(matchReadZero.noMatchFunding, true);

// Listing wording.
assert.equal(grantTraits(grant({ eligibility: "Applicants must provide match funding of 50%." })).noMatchFunding, false);
assert.equal(grantTraits(grant({ eligibility: "A credit check will be carried out." })).noCreditCheck, false);
const minTwo = grantTraits(grant({ eligibility: "You must have been trading for at least two years. UK based." }));
assert.equal(minTwo.minTradingMonths, 24);
assert.equal(suitsCircumstance(minTwo, "new_company"), false);
assert.equal(suitsCircumstance(minTwo, "established_company"), true);
const youngOnly = grantTraits(grant({ eligibility: "Open to businesses trading for less than 3 years." }));
assert.equal(youngOnly.youngBusinessesOnly, true);
assert.equal(suitsCircumstance(youngOnly, "established_company"), false);
assert.equal(suitsCircumstance(youngOnly, "new_company"), true);
assert.equal(suitsCircumstance(plain, "previous_rejection"), true);
// A verified trading rule from the funder's page counts too.
const ruleRead = grantTraits(grant({}), { rules: [{ area: "G02", text: "Must have been trading for at least 3 years" }] });
assert.equal(ruleRead.minTradingMonths, 36);
assert.equal(suitsCircumstance(ruleRead, "new_company"), false);
// Routes from the name when the type is empty.
assert.equal(grantTraits(grant({ opportunityType: null, name: "Tech Accelerator Programme" })).route, "support");
assert.equal(grantTraits(grant({ opportunityType: null, name: "Accelerator Grant Fund" })).route, "grant");

// Government funders.
for (const name of ["Innovate UK", "UKRI", "British Business Bank", "Leeds City Council", "West Midlands Combined Authority", "Scottish Enterprise", "Start Up Loans Company"]) {
  assert.equal(isGovernmentFunder(name), true, name);
}
for (const name of ["Amex", "Founders Factory", "Prince's Trust", "", null]) {
  assert.equal(isGovernmentFunder(name), false, String(name));
}

// Tally.
const counts = tallyCounts([
  { traits: plain, hasReading: false },
  { traits: loan, hasReading: true },
  { traits: grantTraits(grant({ funder: "Innovate UK" })), hasReading: false },
]);
assert.equal(counts.total, 3);
assert.equal(counts.byCircumstance.poor_credit.total, 2);
assert.deepEqual(counts.byCircumstance.poor_credit.routes, { grant: 2, finance: 0, support: 0 });
assert.equal(counts.byCircumstance.previous_rejection.routes.finance, 1);
assert.equal(counts.noPersonalGuarantee, 2);
assert.equal(counts.governmentBacked, 1);
assert.equal(counts.noPersonalGuaranteeAndGovernmentBacked, 1);
assert.equal(counts.readFromFunderPage, 1);

// Reading a visitor's own words.
assert.deepEqual(detectCircumstances("My business has poor credit and has been trading for 6 years."), ["poor_credit", "established_company"]);
assert.deepEqual(detectCircumstances("We're a start-up with a CCJ and can't put in match funding"), ["poor_credit", "new_company", "no_match_funding"]);
assert.deepEqual(detectCircumstances("Trading 18 months, turned down by Innovate UK last year"), ["new_company", "previous_rejection"]);
assert.deepEqual(detectCircumstances("We make furniture"), []);
assert.equal(statedTradingYears("trading for six years"), 6);
assert.equal(statedTradingYears("incorporated 18 months"), 1.5);
assert.equal(checklistFor(["poor_credit"]).length, 2, "one per circumstance plus the evidence item");

// Time to apply: a scored competition is never quick, whatever the listing says.
const competition = grantTraits(grant({ name: "Smart Grant", funder: "Innovate UK", applicationUrl: "https://apply-for-innovation-funding.service.gov.uk/competition/1" }));
assert.equal(competition.quickToApply, false);
assert.equal(typeof counts.quickToApply, "number");

console.log("blocker counts: all checks passed");
