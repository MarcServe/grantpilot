import assert from "assert";
import { estimateGrantEffort, isScoredCompetition, timeRangeLabel } from "@/lib/grant-effort";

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
assert.equal(timeRangeLabel(300), "Half a day");
assert.equal(timeRangeLabel(480), "A day or more");

// A simple form (one page of questions and a pitch deck) is quick, whatever we know of the link.
const simpleForm = {
  amount: 10_000,
  score: 88,
  description: "Apply online with a short form and your pitch deck.",
};
for (const applicationUrlQuality of ["verified_direct", "grant_page"]) {
  const effort = estimateGrantEffort({ ...simpleForm, applicationUrlQuality });
  assert.equal(effort.estimatedTimeLabel, "Under 30 min", applicationUrlQuality);
  assert.ok(effort.workMinutes <= 30);
}
// How sure we are of the link still counts in the ranking minutes, as before.
assert.ok(
  estimateGrantEffort({ ...simpleForm, applicationUrlQuality: "grant_page" }).estimatedMinutes >
    estimateGrantEffort({ ...simpleForm, applicationUrlQuality: "verified_direct" }).estimatedMinutes,
);
// A heavy grant still says so.
assert.equal(complexGrantPage.estimatedTimeLabel, "2–4 hours");
assert.ok(complexGrantPage.workMinutes < complexGrantPage.estimatedMinutes);

// Scored competitions take days, however short their listing (Innovate UK Smart Grants, live record).
const smartGrants = { name: "Innovate UK Smart Grants", funder: "Innovate UK", amount: null, description: null, applicationUrl: "https://apply-for-innovation-funding.service.gov.uk/competition/118/overview", score: 80 };
assert.equal(estimateGrantEffort(smartGrants).estimatedTimeLabel, "A day or more");
assert.equal(estimateGrantEffort({ ...smartGrants, funder: "Someone", name: "Funding call" }).estimatedTimeLabel, "A day or more", "recognised by the IFS address");
assert.equal(estimateGrantEffort({ ...smartGrants, applicationUrl: null, name: "Open call" }).estimatedTimeLabel, "A day or more", "recognised by the funder");
assert.ok(isScoredCompetition({ funder: "EPSRC" }));
assert.ok(isScoredCompetition({ name: "Knowledge Transfer Partnership 2026" }));
assert.ok(!isScoredCompetition({ funder: "Esmée Fairbairn Foundation", applicationUrl: "https://esmeefairbairn.org.uk/apply" }));
// The floor is for the shown time only: ranking minutes are as before.
assert.equal(
  estimateGrantEffort(smartGrants).estimatedMinutes,
  estimateGrantEffort({ ...smartGrants, name: "Grant", funder: "Local fund", applicationUrl: "https://www.example.org/apply" }).estimatedMinutes,
);
// Without wording that the form is short, it is not claimed to be under 30 minutes.
assert.equal(estimateGrantEffort({ amount: 10_000, description: "Grant for small businesses." }).estimatedTimeLabel, "Under an hour");
// Loans ask for a business plan and forecasts.
assert.equal(estimateGrantEffort({ name: "Start Up Loans Scheme", funder: "British Business Bank" }).estimatedTimeLabel, "2–4 hours");
assert.ok(isScoredCompetition({ funder: "UK Space Agency / European Space Agency (ESA)" }));
// A large award is never "under an hour".
assert.equal(estimateGrantEffort({ amount: 150_000, description: "Apply online.", applicationUrlQuality: "verified_direct" }).estimatedTimeLabel, "2–4 hours");

console.log("grant effort tests passed");
