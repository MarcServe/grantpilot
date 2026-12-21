import assert from "node:assert/strict";
import { PLAN_CATALOG, PLAN_LIMITS, type PlanKey } from "../lib/plans";
import { planAllows, teamSeatCheck } from "../lib/plan-features";

// Seats per plan
assert.deepEqual(
  Object.fromEntries((Object.keys(PLAN_LIMITS) as PlanKey[]).map((p) => [p, PLAN_LIMITS[p].teamSeats])),
  { FREE_TRIAL: 0, STARTER: 0, GROWTH: 1, PRO: 3, BUSINESS: 10 },
);

// Owner doesn't use a seat; members and pending invites do
const owner = { role: "OWNER" };
assert.equal(teamSeatCheck("FREE_TRIAL", [owner], []).allowed, false);
assert.match(teamSeatCheck("STARTER", [owner], []).message ?? "", /Growth \(1 colleague\)/);
assert.equal(teamSeatCheck("GROWTH", [owner], []).allowed, true);
assert.equal(teamSeatCheck("GROWTH", [owner, { role: "MEMBER" }], []).allowed, false);
assert.equal(teamSeatCheck("GROWTH", [owner], [{ email: "a@x.co" }]).allowed, false);
// Re-inviting the same address replaces its old invite, so it doesn't count twice
assert.equal(teamSeatCheck("GROWTH", [owner], [{ email: "A@x.co" }], "a@x.co").allowed, true);
const pro = teamSeatCheck("PRO", [owner, { role: "ADMIN" }, { role: "MEMBER" }], [{ email: "c@x.co" }]);
assert.deepEqual([pro.allowed, pro.used, pro.seats], [false, 3, 3]);
assert.match(pro.message ?? "", /3 colleagues/);
assert.equal(teamSeatCheck("BUSINESS", [owner, { role: "MEMBER" }], []).allowed, true);

// Report and bulk drafts: Pro and Business only
for (const [plan, expected] of [["FREE_TRIAL", false], ["STARTER", false], ["GROWTH", false], ["PRO", true], ["BUSINESS", true]] as const) {
  assert.equal(planAllows(plan, "adviser_impact_report"), expected, plan);
  assert.equal(planAllows(plan, "bulk_draft_applications"), expected, plan);
}

// Every plan lists checks, clients and team, and the numbers match the limits
for (const row of PLAN_CATALOG) {
  const block = row.features.find((f) => f.heading === "Checks, clients and team");
  assert.ok(block, `${row.name} lists checks, clients and team`);
  const text = block!.bullets.join(" ");
  assert.ok(text.includes(String(PLAN_LIMITS[row.value].businessChecksPerMonth)), `${row.name} checks`);
  assert.ok(text.includes(String(PLAN_LIMITS[row.value].clientProfiles)), `${row.name} client profiles`);
  const seats = PLAN_LIMITS[row.value].teamSeats;
  if (seats > 0) assert.ok(text.includes(`${seats} colleague`), `${row.name} seats`);
}

console.log("plan gating: all checks passed");
