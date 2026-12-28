import assert from "node:assert/strict";
import { buildWorkQueue, yourItems } from "../lib/adviser-queue";
import { canAct } from "../lib/permissions";
import { homeMembership, isAdviserAccount } from "../lib/account-type";
import { teamInviteEmail, hashInviteToken, newInviteToken } from "../lib/client-invites";
import { colleagueName } from "../lib/adviser-team";
import { buildImpactReport, presetPeriod, reportCsv, successRate } from "../lib/adviser-report";
import { bandFor, mergeClientsForGrant, planBulkStart, MAX_BULK_START } from "../lib/grant-clients";

const now = Date.parse("2026-12-21T09:00:00Z");
const inDays = (n: number) => new Date(now + n * 86_400_000).toISOString();

// --- Work queue ---
{
  const items = buildWorkQueue(
    {
      profiles: [
        { id: "p1", organisationId: "adviser", location: "profile", businessName: "Example One Ltd" },
        { id: "p2", organisationId: "client-org", location: "workspace", businessName: "Example Two Ltd" },
      ],
      applications: [
        { id: "a1", profileId: "p1", grantId: "g1", status: "REVIEW_REQUIRED" },
        { id: "a2", profileId: "p2", grantId: "g2", status: "REVIEW_REQUIRED" },
        { id: "a3", profileId: "p2", grantId: "g3", status: "FILLING", needs_input: [{ q: "Turnover?" }] },
        { id: "a4", profileId: "p1", grantId: "g5", status: "SUBMITTED" },
        { id: "a5", profileId: "missing", grantId: "g1", status: "FILLING", needs_input: [{ q: "x" }] },
      ],
      savedGrants: [
        { profile_id: "p1", grant_id: "g4", status: "saved" },
        { profile_id: "p1", grant_id: "g6", status: "dismissed" },
        { profile_id: "p1", grant_id: "g1", status: "saved" },
      ],
      grants: new Map([
        ["g1", { name: "Grant One", deadline: inDays(2) }],
        ["g2", { name: "Grant Two", deadline: inDays(30) }],
        ["g3", { name: "Grant Three", deadline: null }],
        ["g4", { name: "Grant Four", deadline: inDays(10) }],
        ["g5", { name: "Grant Five", deadline: inDays(1) }],
        ["g6", { name: "Grant Six", deadline: inDays(1) }],
      ]),
      neededDocuments: [
        { id: "d1", profile_id: "p1", grant_id: "g1", title: "Letter of support" },
        { id: "d2", profile_id: "p1", grant_id: "g4", title: "Landlord consent" },
      ],
      invites: [
        { profileId: "p1", email: "founder@example.com", createdAt: inDays(-6), status: "pending" },
        { profileId: "p1", email: "new@example.com", createdAt: inDays(-1), status: "pending" },
      ],
      requests: [
        { id: "r1", businessName: "Asking Ltd", grantName: "Grant Seven", createdAt: inDays(-5), expiresAt: inDays(2), status: "pending" },
        { id: "r2", businessName: "Done Ltd", grantName: null, createdAt: inDays(-5), expiresAt: inDays(2), status: "accepted" },
      ],
    },
    now,
  );
  const kinds = items.map((item) => `${item.kind}:${item.clientName}`);
  assert.deepEqual(kinds, [
    "deadline:Example One Ltd",
    "deadline:Example One Ltd",
    "request:Asking Ltd",
    "answers:Example Two Ltd",
    "review:Example One Ltd",
    "documents:Example One Ltd",
    "invite:Example One Ltd",
    "review:Example Two Ltd",
  ], "urgency order");
  const first = items[0];
  assert.equal(first.title, "Grant One closes in 2 days");
  assert.equal(first.urgent, true, "3 days or less is urgent");
  assert.equal(first.detail, "Application in progress", "an open application wins over the same grant saved");
  assert.equal(items[1].urgent, false, "10 days is not urgent");
  assert.ok(!items.some((item) => item.kind === "deadline" && item.title.startsWith("Grant Two")), "a deadline over 14 days away is left out");
  assert.ok(!items.some((item) => item.kind === "deadline" && item.title.startsWith("Grant Five")), "submitted applications have no deadline item");
  assert.ok(!items.some((item) => item.kind === "deadline" && item.title.startsWith("Grant Six")), "dismissed saved grants are left out");
  assert.ok(!items.some((item) => item.profileId === "missing"), "only this adviser's clients");
  const review = items.filter((item) => item.kind === "review");
  assert.equal(review.find((i) => i.clientName === "Example One Ltd")?.waitingOn, "you", "in your account the review is yours");
  assert.equal(review.find((i) => i.clientName === "Example Two Ltd")?.waitingOn, "client", "in their workspace it's theirs");
  assert.equal(items.filter((i) => i.kind === "documents").length, 1, "documents only for grants being applied for");
  assert.equal(items.filter((i) => i.kind === "invite").length, 1, "an invite under 5 days old isn't chased");
  assert.equal(items.find((i) => i.kind === "request")?.urgent, true, "a request closing within 2 days is urgent");
  assert.equal(yourItems(items).length, items.length - 1);
  assert.equal(new Set(items.map((i) => i.key)).size, items.length, "keys are unique");
  assert.equal(items[0].key, `deadline:p1:g1:${inDays(2).slice(0, 10)}`, "a deadline key changes if the date moves");
  console.log("work queue: ok");
}

// --- Grant to clients ---
{
  assert.equal(bandFor(80), "strong");
  assert.equal(bandFor(79), "within_reach");
  assert.equal(bandFor(50), "within_reach");
  assert.equal(bandFor(49), "weak");
  const clients = mergeClientsForGrant(
    [
      { id: "p1", organisationId: "adviser", location: "profile", businessName: "Bravo Ltd" },
      { id: "p2", organisationId: "client-org", location: "workspace", businessName: "Alpha Ltd" },
      { id: "p3", organisationId: "adviser", location: "profile", businessName: "Charlie Ltd" },
    ],
    [
      { profile_id: "p1", score: 85 },
      { profile_id: "p2", score: 62 },
    ],
    [{ id: "app-1", profileId: "p1" }],
  );
  assert.deepEqual(clients.map((c) => [c.profileId, c.band, c.applicationId]), [
    ["p1", "strong", "app-1"],
    ["p2", "within_reach", null],
    ["p3", null, null],
  ], "best fit first; unscored last; existing applications flagged");

  const plan = planBulkStart(["p1", "p2", "p2", "stranger"], clients);
  assert.deepEqual(plan.notYours, ["stranger"], "only your own clients");
  assert.deepEqual(plan.alreadyApplied.map((c) => c.profileId), ["p1"], "skip ones already applied");
  assert.deepEqual(plan.start.map((c) => c.profileId), ["p2"], "duplicates collapse");

  const many = mergeClientsForGrant(
    Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, organisationId: "adviser", location: "profile" as const, businessName: `Client ${i}` })),
    [],
    [],
  );
  const capped = planBulkStart(many.map((c) => c.profileId), many);
  assert.equal(capped.start.length, MAX_BULK_START, "at most 20 at once");
  assert.equal(capped.overLimit, 5);
  console.log("grant to clients: ok");
}

// --- Results and impact report ---
{
  assert.equal(successRate(0, 0), null, "nothing decided yet");
  assert.equal(successRate(1, 3), 0.25);
  const q4 = presetPeriod("this-quarter", new Date("2026-12-21T09:00:00Z"));
  assert.deepEqual([q4.from, q4.to, q4.label], ["2026-10-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "Q4 2026"]);
  const lastQ = presetPeriod("last-quarter", new Date("2027-02-10T09:00:00Z"));
  assert.equal(lastQ.label, "Q4 2026", "last quarter wraps into the previous year");
  const year = presetPeriod("this-year", new Date("2026-12-21T09:00:00Z"));
  const report = buildImpactReport(
    {
      clients: [
        { profileId: "p1", name: "Alpha Ltd", cohort: "Spring" },
        { profileId: "p2", name: "Bravo Ltd", cohort: "Spring" },
        { profileId: "p3", name: "Charlie Ltd", cohort: null },
      ],
      applications: [
        { profileId: "p1", status: "SUBMITTED", submittedAt: "2026-03-01T10:00:00Z" },
        { profileId: "p1", status: "SUBMITTED", submittedAt: "2025-12-31T23:59:00Z" },
        { profileId: "p2", status: "FILLING", submittedAt: null },
        { profileId: "p2", status: "SUBMITTED", submittedAt: "2026-06-01T10:00:00Z" },
      ],
      outcomes: [
        { profileId: "p1", outcome: "awarded", awardedAmount: 50000, reportedAt: "2026-05-01T10:00:00Z" },
        { profileId: "p1", outcome: "rejected", awardedAmount: null, reportedAt: "2026-07-01T10:00:00Z" },
        { profileId: "p2", outcome: "shortlisted", awardedAmount: null, reportedAt: "2026-08-01T10:00:00Z" },
        { profileId: "p2", outcome: "awarded", awardedAmount: 12000, reportedAt: "2027-01-01T00:00:00Z" },
      ],
    },
    year,
  );
  const alpha = report.rows.find((r) => r.name === "Alpha Ltd")!;
  assert.deepEqual([alpha.submitted, alpha.awarded, alpha.rejected, alpha.amount], [1, 1, 1, 50000], "only this year's submissions and outcomes");
  const bravo = report.rows.find((r) => r.name === "Bravo Ltd")!;
  assert.deepEqual([bravo.submitted, bravo.shortlisted, bravo.awarded], [1, 1, 0], "an award on 1 January falls in next year");
  assert.equal(report.rows[0].name, "Alpha Ltd", "most secured first");
  assert.deepEqual(report.totals, { clients: 3, submitted: 2, shortlisted: 1, awarded: 1, rejected: 1, amount: 50000, successRate: 0.5 });
  assert.deepEqual(report.cohorts.map((c) => [c.cohort, c.clients, c.amount]), [["Spring", 2, 50000]]);
  const spring = buildImpactReport({ clients: [{ profileId: "p3", name: "Charlie Ltd", cohort: null }], applications: [], outcomes: [] }, year, "Spring");
  assert.equal(spring.rows.length, 0, "the cohort filter");
  const csv = reportCsv(report).split("\r\n");
  assert.equal(csv[0], '"Client","Cohort","Applications submitted","Shortlisted","Awarded","Rejected","Amount awarded (£)","Success rate"');
  assert.equal(csv[1], '"Alpha Ltd","Spring","1","0","1","1","50000","50%"');
  assert.equal(csv[csv.length - 1], '"All clients","","2","1","1","1","50000","50%"');
  console.log("impact report: ok");
}

// --- Team access ---
{
  for (const role of ["OWNER", "ADMIN"]) {
    assert.equal(canAct(role, "manage_team"), true);
    assert.equal(canAct(role, "assign_clients"), true);
  }
  for (const role of ["MEMBER", "ADVISER", "VIEWER"]) {
    assert.equal(canAct(role, "manage_team"), false, `${role} can't manage the team`);
    assert.equal(canAct(role, "assign_clients"), false);
  }
  // A colleague's home is the partner account they joined, not their own automatic account.
  const colleague = [
    { role: "OWNER", organisationId: "own", organisation: { type: "FOUNDER" } },
    { role: "MEMBER", organisationId: "partner", organisation: { type: "AGENCY" } },
    { role: "ADVISER", organisationId: "client", organisation: { type: "AGENCY" } },
  ];
  assert.equal(homeMembership(colleague)?.organisationId, "partner");
  assert.equal(isAdviserAccount(colleague), true);
  const founder = [{ role: "OWNER", organisationId: "own", organisation: { type: "FOUNDER" } }];
  assert.equal(homeMembership(founder)?.organisationId, "own", "no adviser account: your own");
  const ownerOfTwo = [
    { role: "MEMBER", organisationId: "other-partner", organisation: { type: "AGENCY" } },
    { role: "OWNER", organisationId: "my-partner", organisation: { type: "AGENCY" } },
  ];
  assert.equal(homeMembership(ownerOfTwo)?.organisationId, "my-partner", "the one you own comes first");
  assert.equal(isAdviserAccount([{ role: "ADVISER", organisationId: "client", organisation: { type: "AGENCY" } }, ...founder]), false, "advising a client never makes you an adviser account");

  const token = newInviteToken();
  assert.equal(hashInviteToken(token.token), token.tokenHash);
  const email = teamInviteEmail({ inviterName: "Sam <Lead>", organisationName: "Example Growth", role: "ADMIN", link: "https://www.grantscopilot.com/team-invite?token=abc" });
  assert.equal(email.subject, "Sam <Lead> invited you to join Example Growth on GrantsCopilot");
  const sameName = teamInviteEmail({ inviterName: "example growth ", organisationName: "Example Growth", role: "MEMBER", link: "https://www.grantscopilot.com/team-invite?token=abc" });
  assert.equal(sameName.subject, "You’re invited to join Example Growth on GrantsCopilot", "inviter named like the team is left out");
  assert.match(sameName.text, /^You’ve been invited to join Example Growth on GrantsCopilot as a team member\./);
  assert.match(email.text, /as an admin/);
  assert.match(email.html, /Sam &lt;Lead&gt;/, "names are escaped in the email");
  assert.equal(colleagueName("sarah.jones@example.co.uk"), "Sarah Jones");
  console.log("team access: ok");
}
