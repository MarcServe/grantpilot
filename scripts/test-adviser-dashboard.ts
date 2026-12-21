import assert from "node:assert/strict";
import { buildWorkQueue, yourItems } from "../lib/adviser-queue";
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
