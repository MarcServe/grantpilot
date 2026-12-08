import assert from "node:assert/strict";
import { numberInQuote, parseFitReading, quoteOnPage, summaryMatchesQuote, verifyFitReading } from "../lib/fit-terms-reader";

const page = "Manufacturing Scale-up Network Plus. You must be based at a UK research organisation eligible for UKRI funding. Projects can run for up to 60 months, including a 12-month scoping phase. Opening date : 14 October 2026 Closing date : 9 December 2026, 4:00pm. Flexible funding is available to support up to 50% of the total eligible project costs. We will not fund: any costs or fees associated with attending international conferences. Payments are made quarterly in arrears. Decisions are usually made within 8 weeks.";

// Punctuation the model trims or adds does not matter; words must match in order.
assert.ok(quoteOnPage("Projects can run for up to 60 months.", page));
assert.ok(quoteOnPage("Closing date: 9 December 2026, 4:00pm", page));
assert.ok(!quoteOnPage("Projects can run for up to 72 months", page));
assert.ok(!quoteOnPage("up to", page), "too short to prove anything");

// A summary has to be about what its quote says.
assert.ok(summaryMatchesQuote("Projects can run for up to 60 months", "Projects can run for up to 60 months, including a 12-month scoping phase"));
assert.ok(!summaryMatchesQuote("We will not fund equipment or building construction", "any costs or fees associated with attending international conferences"));

const reading = verifyFitReading({
  rules: [
    { area: "G01", text: "Must be at a UK research organisation", quote: "You must be based at a UK research organisation eligible for UKRI funding." },
    { area: "G04", text: "No equipment or building costs", quote: "any costs or fees associated with attending international conferences" },
    { area: "G99", text: "Bad area", quote: "Projects can run for up to 60 months" },
    { area: "G08", text: "Invented rule", quote: "Applications close on 1 January 2030" },
  ],
  terms: {
    paymentTiming: { value: "Paid quarterly in arrears", kind: "in_arrears", quote: "Payments are made quarterly in arrears." },
    decisionTime: { value: "8 weeks", days: 56, quote: "Decisions are usually made within 8 weeks." },
    matchFunding: { value: "50%", percent: 50, quote: "Flexible funding is available to support up to 50% of the total eligible project costs." },
    personalGuarantee: { value: "Not required", kind: "not_required", quote: "No personal guarantee is needed." },
    interestRate: { value: "6%", quote: "Payments are made quarterly in arrears." },
    security: { value: "Not required", kind: "maybe", quote: "Payments are made quarterly in arrears." },
  },
}, page, { name: "Manufacturing Scale-up Network Plus" }, "https://example.org/p");
assert.ok(!("rejected" in reading));
if (!("rejected" in reading)) {
  assert.deepEqual(reading.rules.map((rule) => rule.area), ["G01"]);
  assert.equal(reading.terms.paymentTiming?.kind, "in_arrears");
  assert.equal(reading.terms.decisionTime?.days, 56);
  assert.equal(reading.terms.matchFunding?.percent, 50);
  assert.equal(reading.terms.personalGuarantee, undefined, "a quote not on the page is dropped");
  assert.equal(reading.terms.interestRate, undefined, "a value the quote does not show is dropped");
  assert.equal(reading.terms.security, undefined, "an unknown kind is dropped");
  assert.equal(reading.dropped?.length, 6);
  assert.deepEqual(parseFitReading(JSON.parse(JSON.stringify(reading)))?.rules.length, 1);
}
assert.ok("rejected" in verifyFitReading({ rules: [] }, page, { name: "Creative Export Voucher" }, "u"));
assert.equal(parseFitReading({ version: 99, rules: [], terms: {} }), null);

// A Grants.gov record's "Cost sharing or matching requirement: No." is a stated 0% share.
const record = "Opportunity title: Small Business Innovation Research.\nCost sharing or matching requirement: No.\nAward ceiling: $305,000.";
const noMatch = verifyFitReading(
  { terms: { matchFunding: { value: "No", percent: 0, quote: "Cost sharing or matching requirement: No." }, fees: { value: "2% fee", quote: "Award ceiling: $305,000." } } },
  record,
  { name: "Small Business Innovation Research" },
  "u",
);
assert.ok(!("rejected" in noMatch));
if (!("rejected" in noMatch)) {
  assert.equal(noMatch.terms.matchFunding?.percent, 0);
  // Only the no-match wording is excused: other values still need their numbers in the quote.
  assert.equal(noMatch.terms.fees, undefined);
}
// The application's shape: each number must be stated in its quote.
const applicationPage = "EIC Accelerator short proposal. A short 12-page form where you must summarise your proposal. The application process consists of four steps. Answer each question in up to 1,500 characters or 400 words. Shortlisted applicants are invited to a face-to-face interview with a jury.";
const shape = verifyFitReading(
  { terms: {
    pages: { value: "12-page form", count: 12, quote: "A short 12-page form where you must summarise your proposal." },
    stages: { value: "4 steps", count: 4, quote: "The application process consists of four steps." },
    wordLimit: { value: "400 words", count: 400, quote: "Answer each question in up to 1,500 characters or 400 words." },
    questions: { value: "10 questions", count: 10, quote: "Answer each question in up to 1,500 characters or 400 words." },
    interview: { value: "Interview with a jury", kind: "required", quote: "Shortlisted applicants are invited to a face-to-face interview with a jury." },
  } },
  applicationPage,
  { name: "EIC Accelerator" },
  "u",
);
assert.ok(!("rejected" in shape));
if (!("rejected" in shape)) {
  assert.equal(shape.terms.pages?.count, 12);
  assert.equal(shape.terms.stages?.count, 4, "a number written as a word counts");
  assert.equal(shape.terms.wordLimit?.count, 400);
  assert.equal(shape.terms.questions, undefined, "10 is not in the quote, so it is dropped");
  assert.equal(shape.terms.interview?.kind, "required");
}
// Each shape term's quote must say so: reporting is not an interview, strands are not stages.
const misread = verifyFitReading(
  { terms: {
    interview: { value: "Interview", kind: "required", quote: "You will be required to report on your project." },
    stages: { value: "2 stages", count: 2, quote: "This competition is split into two strands." },
  } },
  "EIC Accelerator short proposal. You will be required to report on your project. This competition is split into two strands.",
  { name: "EIC Accelerator" },
  "u",
);
assert.ok(!("rejected" in misread) && !misread.terms.interview && !misread.terms.stages);
assert.ok(numberInQuote(1500, "up to 1,500 characters"));
assert.ok(!numberInQuote(15, "up to 1,500 characters"));
assert.ok(numberInQuote(2, "There are two stages."));
console.log("fit terms reader: ok");
