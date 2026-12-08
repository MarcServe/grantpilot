import assert from "assert";
import { estimateGrantEffort, timeRangeLabel } from "@/lib/grant-effort";

const directQuick = estimateGrantEffort({
  amount: 40_000,
  deadline: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  applicationUrlQuality: "verified_direct",
  score: 90,
  description: "Short application for SME innovation projects.",
});

assert.equal(directQuick.effortBand, "Quick win");
assert.equal(directQuick.priorityLabel, "Apply today");
assert.ok(directQuick.opportunityScore >= 70);

const complexGrantPage = estimateGrantEffort({
  amount: 500_000,
  deadline: new Date(Date.now() + 80 * 86_400_000).toISOString(),
  applicationUrlQuality: "grant_page",
  score: 62,
  eligibility:
    "Collaborative research and development grant requiring academic partners, match funding, work packages, budget narrative, monitoring and evaluation.",
  missingCriteria: ["Partner letter", "Financial statements"],
});

assert.equal(complexGrantPage.effortBand, "Strategic");
assert.ok(complexGrantPage.estimatedMinutes > directQuick.estimatedMinutes);
assert.notEqual(complexGrantPage.priorityLabel, "Apply today");

const noAmountMedium = estimateGrantEffort({
  amount: null,
  applicationUrlQuality: "verified_portal",
  score: 74,
  description: "Business support grant with standard eligibility questions.",
});

assert.equal(noAmountMedium.roatLabel, "Medium");
assert.ok(noAmountMedium.estimatedTimeLabel.length > 0);

// The label is an honest range for the work, not a precise time.
assert.equal(timeRangeLabel(15), "Under 30 min");
assert.equal(timeRangeLabel(30), "Under 30 min");
assert.equal(timeRangeLabel(45), "Under an hour");
assert.equal(timeRangeLabel(60), "Under an hour");
assert.equal(timeRangeLabel(105), "1–2 hours");
assert.equal(timeRangeLabel(180), "2–4 hours");
assert.equal(timeRangeLabel(300), "Half a day or more");

// A simple form (one page of questions and a pitch deck) is quick, whatever we know of the link.
const simpleForm = {
  amount: 10_000,
  score: 88,
  description: "Apply online with a short form and your pitch deck.",
};
for (const applicationUrlQuality of ["verified_direct", "grant_page"]) {
  const effort = estimateGrantEffort({ ...simpleForm, applicationUrlQuality });
  assert.equal(effort.estimatedTimeLabel, "Under 30 min", applicationUrlQuality);
  assert.equal(effort.workMinutes, 25);
}
// How sure we are of the link still counts in the ranking minutes, as before.
assert.ok(
  estimateGrantEffort({ ...simpleForm, applicationUrlQuality: "grant_page" }).estimatedMinutes >
    estimateGrantEffort({ ...simpleForm, applicationUrlQuality: "verified_direct" }).estimatedMinutes,
);
// A heavy grant still says so.
assert.equal(complexGrantPage.estimatedTimeLabel, "2–4 hours");
assert.ok(complexGrantPage.workMinutes < complexGrantPage.estimatedMinutes);

console.log("grant effort tests passed");
