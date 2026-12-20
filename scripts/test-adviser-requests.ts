import assert from "node:assert/strict";
import {
  MAX_OPEN_REQUESTS,
  canRespond,
  cleanRequestMessage,
  dueForReminder,
  dueToExpire,
  isRequestOpen,
  newRequestEmail,
  requestExpiry,
  requestOutcomeEmail,
  requestProblem,
  shownStatus,
  type RequestCheck,
} from "../lib/adviser-request-rules";

const DAY = 86_400_000;
const start = Date.parse("2026-12-20T10:00:00Z");
const at = (days: number) => start + days * DAY;
const request = { status: "pending", createdAt: new Date(start).toISOString(), expiresAt: requestExpiry(start), reminderSentAt: null as string | null };

// Timing: reminder on day 3, closed after day 7
{
  assert.equal(request.expiresAt, "2026-12-27T10:00:00.000Z", "requests run for 7 days");
  assert.equal(isRequestOpen(request, at(6.9)), true);
  assert.equal(isRequestOpen(request, at(7)), false, "closed at 7 days");
  assert.equal(shownStatus(request, at(8)), "expired", "past its 7 days reads as no reply before the job runs");
  assert.equal(shownStatus({ ...request, status: "accepted" }, at(8)), "accepted");
  assert.equal(dueForReminder(request, at(2.9)), false, "no reminder before day 3");
  assert.equal(dueForReminder(request, at(3)), true, "reminder on day 3");
  assert.equal(dueForReminder({ ...request, reminderSentAt: new Date(at(3)).toISOString() }, at(4)), false, "only one reminder");
  assert.equal(dueForReminder({ ...request, status: "accepted" }, at(4)), false, "no reminder once answered");
  assert.equal(dueForReminder(request, at(7.5)), false, "no reminder once expired");
  assert.equal(dueToExpire(request, at(6)), false);
  assert.equal(dueToExpire(request, at(7)), true);
  assert.equal(dueToExpire({ ...request, status: "withdrawn" }, at(9)), false, "only pending requests expire");
  console.log("request timing: ok");
}

// Who may ask
{
  const ok: RequestCheck = { role: "OWNER", businessIsAdviserAccount: false, hasProfile: true, sameOrganisation: false, adviserListed: true, alreadyAdvising: false, openWithThisAdviser: false, openCount: 0 };
  assert.equal(requestProblem(ok), null);
  assert.equal(requestProblem({ ...ok, role: "ADMIN" }), null);
  assert.match(requestProblem({ ...ok, role: "MEMBER" })!, /owner or an admin/);
  assert.match(requestProblem({ ...ok, role: "ADVISER" })!, /owner or an admin/, "an adviser in a client's workspace can't ask on their behalf");
  assert.match(requestProblem({ ...ok, businessIsAdviserAccount: true })!, /Adviser accounts/);
  assert.match(requestProblem({ ...ok, hasProfile: false })!, /business profile/);
  assert.match(requestProblem({ ...ok, sameOrganisation: true })!, /your own listing/);
  assert.match(requestProblem({ ...ok, adviserListed: false })!, /isn’t taking requests/);
  assert.match(requestProblem({ ...ok, alreadyAdvising: true })!, /already works with you/);
  assert.match(requestProblem({ ...ok, openWithThisAdviser: true })!, /already asked/);
  assert.equal(requestProblem({ ...ok, openCount: MAX_OPEN_REQUESTS - 1 }), null);
  assert.match(requestProblem({ ...ok, openCount: MAX_OPEN_REQUESTS })!, /3 requests waiting/, "at most 3 open requests");
  assert.equal(canRespond("OWNER"), true);
  assert.equal(canRespond("MEMBER"), true);
  assert.equal(canRespond("VIEWER"), false);
  assert.equal(canRespond("ADVISER"), false, "only people in the adviser's own account answer");
  console.log("request permissions: ok");
}

// Messages
{
  assert.ok("error" in cleanRequestMessage("Help"), "too short");
  assert.ok("error" in cleanRequestMessage("x".repeat(1001)), "too long");
  const ok = cleanRequestMessage("  We need help with an Innovate UK bid.\n\n\n\nThanks  ");
  assert.ok("message" in ok && ok.message === "We need help with an Innovate UK bid.\n\nThanks");
  console.log("request messages: ok");
}

// Emails
{
  const input = { businessName: "Acme <Ltd>", adviserName: "North & Co", grantName: "Smart Grant", message: "Please <help>", appUrl: "https://www.grantscopilot.com/" };
  const fresh = newRequestEmail(input);
  assert.equal(fresh.subject, "Acme <Ltd> has asked for your help about Smart Grant");
  assert.match(fresh.html, /Acme &lt;Ltd&gt; found North &amp; Co on GrantsCopilot/);
  assert.match(fresh.html, /Their message: “Please &lt;help&gt;”/);
  assert.match(fresh.html, /href="https:\/\/www\.grantscopilot\.com\/clients#requests"/);
  assert.doesNotMatch(fresh.html, /<help>|<Ltd>/);
  const reminder = newRequestEmail({ ...input, reminder: true, daysLeft: 4 });
  assert.match(reminder.subject, /^Reminder: /);
  assert.match(reminder.html, /closes in 4 days/);
  const accepted = requestOutcomeEmail({ ...input, outcome: "accepted" });
  assert.match(accepted.subject, /North & Co will help you about Smart Grant/);
  assert.match(accepted.html, /remove their access in Settings/);
  const declined = requestOutcomeEmail({ ...input, outcome: "declined", reason: "Fully <booked>" });
  assert.match(declined.html, /Their note: “Fully &lt;booked&gt;”/);
  assert.match(declined.html, /\/grants\/advisers/);
  assert.doesNotMatch(requestOutcomeEmail({ ...input, outcome: "declined", reason: " " }).html, /Their note/);
  assert.match(requestOutcomeEmail({ ...input, outcome: "expired" }).html, /didn’t reply to your request about Smart Grant within 7 days/);
  console.log("request emails: ok");
}

console.log("adviser requests: all checks passed");
