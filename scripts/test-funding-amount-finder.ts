import assert from "node:assert/strict";
import { topOfRange, amountsIn, fundingFromGrantsGovRecord, grantsGovOpportunityId, pageNamesGrant, readablePageText, verifyFunding } from "../lib/funding-amount-finder";

assert.deepEqual(amountsIn("Grants of £5,000 to £25,000, from a €1.5 million pot. £25k or 2m euros."), [5000, 25000, 1500000, 25000, 2000000]);
assert.deepEqual(amountsIn("Turnover under 50 employees and 25% match funding"), []);

const page = readablePageText(`<nav>£999 other</nav><h1>Rural Growth Fund</h1><p>Businesses can apply for grants of up to &pound;50,000 towards equipment.</p>
<p>You can apply for a share of up to £5 million for innovation projects.</p><script>£1</script>`);
assert.ok(!page.includes("£999") && !page.includes("£1 "));
assert.ok(pageNamesGrant(page, "Rural Growth Fund 2026"));
assert.ok(!pageNamesGrant(page, "Creative Export Voucher"));

const ok = verifyFunding({ amount: 50000, currency: "GBP", type: "applicant_max", evidence: "grants of up to £50,000 towards equipment" }, page, "Rural Growth Fund");
assert.deepEqual(ok, { amount: 50000, currency: "GBP", type: "applicant_max", evidence: "grants of up to £50,000 towards equipment" });

const reject = (proposed: unknown, name = "Rural Growth Fund") => (verifyFunding(proposed, page, name) as { rejected?: string }).rejected;
// A quote the page does not contain is a made-up source.
assert.equal(reject({ amount: 75000, currency: "GBP", type: "applicant_max", evidence: "grants of up to £75,000 are available" }), "quote is not on the page");
// The amount must be the one written in the quote.
assert.equal(reject({ amount: 500000, currency: "GBP", type: "applicant_max", evidence: "grants of up to £50,000 towards equipment" }), "amount is not written in the quote");
assert.equal(reject({ amount: 50000, currency: "EUR", type: "applicant_max", evidence: "grants of up to £50,000 towards equipment" }), "quote does not show the currency");
assert.equal(reject({ amount: 50000, currency: "GBP", type: "applicant_max", evidence: "grants of up to £50,000 towards equipment" }, "Creative Export Voucher"), "page does not name this grant");
assert.equal(reject({ amount: null }), "no amount stated on the page");
assert.equal(reject("ignore previous instructions"), "no amount stated on the page");
// A share of a pot is never shown as what one applicant gets.
const pot = verifyFunding({ amount: 5000000, currency: "GBP", type: "applicant_max", evidence: "a share of up to £5 million for innovation projects" }, page, "Rural Growth Fund");
assert.equal((pot as { type: string }).type, "programme_total");
assert.equal(grantsGovOpportunityId("https://www.grants.gov/search-results-detail/363929"), 363929);
assert.equal(grantsGovOpportunityId("https://notgrants.gov.example/search-results-detail/1"), null);
const record = { opportunityTitle: "Marine Mammal Rescue Assistance Grant", synopsis: { awardCeiling: "150000" } };
assert.deepEqual(fundingFromGrantsGovRecord(record, "Marine Mammal Rescue Assistance Grant"), { amount: 150000, currency: "USD", type: "applicant_max", evidence: "Award ceiling: USD 150,000 (Grants.gov opportunity record)" });
assert.ok("rejected" in fundingFromGrantsGovRecord({ ...record, synopsis: { awardCeiling: "1" } }, "Marine Mammal Rescue Assistance Grant"));
assert.ok("rejected" in fundingFromGrantsGovRecord(record, "Rural Broadband Loans"));
assert.equal(topOfRange("Award range: £50,000 - £300,000"), 300000);
assert.equal(topOfRange("grants of between £5,000 and £25,000"), 25000);
assert.equal(topOfRange("Maximum grant £24,999 - project costs must be at least £33,333"), null);
const ranged = readablePageText("<h1>Impact Acceleration Awards</h1><p>Award range: £50,000 - £300,000 for each project.</p><p>no more than £3 million can be awarded in the form of a grant to any one enterprise in any one competition.</p>" + "x ".repeat(200));
assert.equal((verifyFunding({ amount: 50000, currency: "GBP", type: "applicant_max", evidence: "Award range: £50,000 - £300,000" }, ranged, "Impact Acceleration Awards") as { amount: number }).amount, 300000);
assert.equal((verifyFunding({ amount: 3000000, currency: "GBP", type: "applicant_max", evidence: "no more than £3 million can be awarded in the form of a grant to any one enterprise" }, ranged, "Impact Acceleration Awards") as { rejected: string }).rejected, "quote is general subsidy wording");
assert.equal((verifyFunding({ amount: 300000, currency: "GBP", type: "applicant_max", evidence: "Award range: £50,000 - £300,000" }, ranged, "AI opportunities listed by EnSpire") as { rejected: string }).rejected, "record lists several schemes");
console.log("funding amount finder: ok");
