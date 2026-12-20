import assert from "node:assert/strict";
import { hasClientsView, isAdviserAccount, ownMembership } from "../lib/account-type";
import { buildClientRows, cleanCohort, clientsCsv, csvCell, sortClients, waitingOn } from "../lib/adviser-clients";

const now = new Date("2026-12-20T12:00:00Z");
const rows = buildClientRows({
  now,
  profiles: [
    { id: "p1", organisationId: "adviser", location: "profile", businessName: "EXAMPLE ONE LTD", registrationNumber: "01234567", updatedAt: "2026-12-18T10:00:00Z" },
    { id: "p2", organisationId: "client-org", location: "workspace", businessName: "Example Two", registrationNumber: null, updatedAt: "2026-12-01T10:00:00Z" },
    { id: "p3", organisationId: "adviser", location: "profile", businessName: "  ", registrationNumber: null },
  ],
  assessments: [
    { profile_id: "p1", score: 85 },
    { profile_id: "p1", score: 80 },
    { profile_id: "p1", score: 65 },
    { profile_id: "p1", score: 40 },
    { profile_id: "p2", score: 55 },
  ],
  applications: [
    { profileId: "p1", status: "REVIEW_REQUIRED", grantId: "g1", updatedAt: "2026-12-19T09:00:00Z" },
    { profileId: "p2", status: "REVIEW_REQUIRED", grantId: "g2" },
    { profileId: "p2", status: "SUBMITTED", grantId: "g3" },
  ],
  savedGrants: [
    { profile_id: "p1", grant_id: "g4", status: "saved" },
    { profile_id: "p1", grant_id: "g5", status: "dismissed" },
    { profile_id: "p2", grant_id: "g6", status: "saved" },
  ],
  grantDeadlines: new Map([
    ["g1", "2027-02-01T00:00:00Z"],
    ["g4", "2027-01-10T00:00:00Z"],
    ["g5", "2027-01-01T00:00:00Z"],
    ["g2", "2026-11-01T00:00:00Z"],
    ["g6", null],
  ]),
  customDocuments: [
    { profile_id: "p1", status: "have", document_id: null },
    { profile_id: "p1", status: "needed", document_id: "d1" },
    { profile_id: "p1", status: "needed", document_id: null },
  ],
  invites: [
    { profileId: "p1", status: "revoked", email: "old@example.com", createdAt: "2026-12-01T00:00:00Z" },
    { profileId: "p1", status: "pending", email: "founder@example.com", createdAt: "2026-12-15T00:00:00Z" },
  ],
  cohorts: new Map([["p1", { cohort: "Spring 2027", notes: "Met 20 Dec" }]]),
  checkRisks: new Map([["p1", { red: 1, amber: 4 }]]),
});
const [one, two, three] = rows;
assert.equal(one.strongMatches, 2, "scores of 80 and over");
assert.equal(one.withinReach, 1, "50 to 79");
assert.equal(one.nextDeadline, "2027-01-10T00:00:00Z", "the soonest future deadline; dismissed grants don't count");
assert.equal(one.waitingOn, "you", "in your own account every decision is yours");
assert.deepEqual(one.documents, { ready: 2, total: 3 });
assert.deepEqual(one.invite, { status: "invited", sentAt: "2026-12-15T00:00:00Z", email: "founder@example.com" });
assert.equal(one.cohort, "Spring 2027");
assert.deepEqual(one.risks, { red: 1, amber: 4 });
assert.equal(one.lastActivity, "2026-12-19T09:00:00Z");
assert.equal(two.waitingOn, "client", "in their workspace, a review is theirs");
assert.equal(two.invite.status, "joined");
assert.equal(two.nextDeadline, null, "past deadlines and missing dates are left out");
assert.deepEqual(two.applications, { inProgress: 0, awaitingReview: 1, submitted: 1 });
assert.equal(three.name, "Unnamed client");
assert.equal(three.waitingOn, null);
assert.equal(three.invite.status, "none");

// Who it waits on.
assert.equal(waitingOn("workspace", [{ status: "FILLING", needs_input: [{ q: "x" }] }]), "you", "missing answers are the adviser's to chase");
assert.equal(waitingOn("workspace", [{ status: "SUBMITTED" }]), null);

// Sorting.
assert.deepEqual(sortClients(rows).map((row) => row.profileId), ["p1", "p2", "p3"], "soonest deadline first; none last, then by name");
assert.deepEqual(sortClients(rows, "matches").map((row) => row.profileId), ["p1", "p2", "p3"]);
assert.deepEqual(sortClients(rows, "name").map((row) => row.name), ["EXAMPLE ONE LTD", "Example Two", "Unnamed client"]);

// Cohorts and CSV.
assert.equal(cleanCohort("  Spring   2027 "), "Spring 2027");
assert.equal(cleanCohort(""), null);
assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"", "formulas are neutralised");
assert.equal(csvCell("-1+2"), "\"'-1+2\"");
assert.equal(csvCell("@cmd"), "\"'@cmd\"");
assert.equal(csvCell("Plain, with comma"), "\"Plain, with comma\"");
const csv = clientsCsv(rows);
assert.equal(csv.split("\r\n").length, 4, "header plus three clients");
assert.match(csv.split("\r\n")[1], /^"EXAMPLE ONE LTD","01234567","Spring 2027","Your client profile","2","1","2027-01-10"/);
// Adviser accounts and the Clients view.
const business = [{ role: "OWNER", organisationId: "a", organisation: { type: "FOUNDER", profiles: [{ isClient: false }] } }];
const agency = [{ role: "OWNER", organisationId: "a", organisation: { type: "AGENCY", profiles: [] } }];
const businessWithClient = [{ role: "OWNER", organisationId: "a", organisation: { type: "FOUNDER", profiles: [{ isClient: false }, { isClient: true }] } }];
const advising = [...business, { role: "ADVISER", organisationId: "c", organisation: { type: "AGENCY", profiles: [] } }];
assert.equal(isAdviserAccount(business), false);
assert.equal(isAdviserAccount(agency), true);
assert.equal(isAdviserAccount([{ role: "ADVISER", organisationId: "c", organisation: { type: "AGENCY" } }, ...business]), false, "a client's account type never makes you an adviser");
assert.equal(ownMembership(advising)?.organisationId, "a", "your own account, not the one you advise");
assert.equal(hasClientsView(business), false);
assert.equal(hasClientsView(agency), true);
assert.equal(hasClientsView(businessWithClient), true, "a business that keeps a client profile sees Clients");
assert.equal(hasClientsView(advising), true, "so does anyone advising a client's workspace");
console.log("adviser clients: ok");
