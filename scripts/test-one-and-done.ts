import assert from "node:assert/strict";
import { ASSISTANT_READY_COMPLETION, MAX_QUESTIONS_PER_GRANT, NO_INVENTED_FIGURES, ONE_AND_DONE_MAX, STANDARD_GRANT_QUESTIONS, oneAndDoneEmail, preparationCount, questionsToDraft, type ReadyGrant } from "@/lib/one-and-done";

// How many grants get drafted
assert.equal(preparationCount(4, 25), ONE_AND_DONE_MAX, "never more than the top 3");
assert.equal(preparationCount(3, 1), 1, "Free plan: its one prep");
assert.equal(preparationCount(3, 0), 0, "no preps left: nothing drafted");
assert.equal(preparationCount(2, Infinity), 2, "unlimited: every pick, up to 3");
assert.equal(preparationCount(0, 10), 0);
assert.equal(preparationCount(3, -2), 0);
console.log("preparation count: ok");

// Which questions get drafted
assert.deepEqual(questionsToDraft([]).map((q) => q.question), STANDARD_GRANT_QUESTIONS.map((q) => q.question), "no published questions: the standard ones");
assert.deepEqual(questionsToDraft([{ question: "  " }]).map((q) => q.question), STANDARD_GRANT_QUESTIONS.map((q) => q.question));
assert.ok(questionsToDraft([]).every((q) => q.guidance === NO_INVENTED_FIGURES), "every question says not to invent figures");
assert.equal(questionsToDraft([{ question: "Published Q" }])[0].guidance, NO_INVENTED_FIGURES, "published questions too");
const many = Array.from({ length: 10 }, (_, i) => ({ question: `Q${i}` }));
assert.equal(questionsToDraft(many).length, MAX_QUESTIONS_PER_GRANT);
assert.equal(questionsToDraft([{ question: "Describe <your> project", wordLimit: 200 }])[0].wordLimit, 200);
console.log("questions: ok");

// The ready email
const met = { status: "met" as const, reason: "UK limited company" };
const grant = (over: Partial<ReadyGrant>): ReadyGrant => ({
  grantId: "g1",
  grantName: "Smart <Growth> Grant",
  funder: "Example Council",
  deadline: "2027-03-31T00:00:00Z",
  fitChecks: { company: met, funding: { status: "check", reason: "Confirm match funding" }, terms: met, metCount: 2 },
  drafted: true,
  directUrl: "https://www.example.gov.uk/apply",
  ...over,
});
const ready = oneAndDoneEmail({
  appUrl: "https://www.grantscopilot.com/",
  businessName: "Acme Ltd",
  grants: [grant({}), grant({ grantId: "g 2", drafted: false, directUrl: null, deadline: null, fitChecks: null })],
  notDraftedForPlan: 1,
  completion: 80,
});
assert.equal(ready.subject, "1 grant application prepared for Acme Ltd");
assert.match(ready.html, /Smart &lt;Growth&gt; Grant/, "names escaped");
assert.match(ready.html, /href="https:\/\/www\.example\.gov\.uk\/apply"/, "funder link when trusted");
assert.match(ready.html, /href="https:\/\/www\.grantscopilot\.com\/grants\/g%202"/, "our grant page when there's no trusted link");
assert.match(ready.text, /2 of 3 checks met/);
assert.match(ready.text, /✓ Company: UK limited company/);
assert.match(ready.text, /\? Funding: Confirm match funding/);
assert.match(ready.text, /Open all year/);
assert.match(ready.text, /grant-assistant\?grantId=g1/);
assert.match(ready.html, /Grant Question Assistant/);
assert.match(ready.text, /1 more match wasn't drafted/);
assert.doesNotMatch(ready.html, /grantscopilot\.com\/\/grants/, "no double slash");
const spaced = oneAndDoneEmail({ appUrl: "https://www.grantscopilot.com\n", businessName: "Acme", grants: [grant({})], notDraftedForPlan: 1, completion: 80 });
assert.doesNotMatch(spaced.html, /grantscopilot\.com\s+\//, "a stray line break in the app URL doesn't break links");
assert.doesNotMatch(spaced.html, /prepare more: https?:/, "the plan note shows a link, not a raw address");
const thin = oneAndDoneEmail({ appUrl: "https://x.test", businessName: null, grants: [grant({ drafted: false })], notDraftedForPlan: 0, completion: ASSISTANT_READY_COMPLETION - 1 });
assert.equal(thin.subject, "Your top 1 grant match for your business");
assert.match(thin.html, /59% complete/);
assert.match(thin.html, /x\.test\/profile/, "points to finishing the DNA first");
const none = oneAndDoneEmail({ appUrl: "https://x.test", businessName: "Acme", grants: [], notDraftedForPlan: 0, completion: 90 });
assert.equal(none.subject, "We've checked open funding for your business");
assert.match(none.text, /None fits well enough/);
console.log("ready email: ok");
