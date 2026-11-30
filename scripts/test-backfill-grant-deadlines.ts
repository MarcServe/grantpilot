import assert from "node:assert/strict";
import { pageText, readDeadline } from "./backfill-grant-deadlines";

const now = new Date("2026-11-30T12:00:00Z");

const future = readDeadline("Applications close on 15 January 2027 at 11am. Published 3 March 2026.", now);
assert.equal(future.outcome, "deadline_found");
assert.equal(future.deadline?.slice(0, 10), "2027-01-15");

const american = readDeadline("The deadline is January 15, 2027.", now);
assert.equal(american.deadline?.slice(0, 10), "2027-01-15");

const past = readDeadline("Closing date: 4 September 2026. Winners announced soon.", now);
assert.equal(past.outcome, "expired");
assert.equal(past.deadline?.slice(0, 10), "2026-09-04");

const closed = readDeadline("This fund is now closed. Thank you to everyone who applied.", now);
assert.equal(closed.outcome, "expired");

const rolling = readDeadline("Applications are accepted on a rolling basis and reviewed monthly.", now);
assert.equal(rolling.outcome, "rolling");

const unrelatedDate = readDeadline("Page last updated 12 December 2026. Our next webinar is on 9 January 2027.", now);
assert.equal(unrelatedDate.outcome, "unknown", "A date with no deadline wording nearby is not a deadline.");

const nextRound = readDeadline("Round 1 closed on 1 June 2026. Round 2 applications close 20 February 2027.", now);
assert.equal(nextRound.outcome, "deadline_found", "An open later round wins over an earlier closed one.");
assert.equal(nextRound.deadline?.slice(0, 10), "2027-02-20");

assert.equal(readDeadline("Nothing relevant here.", now).outcome, "unknown");
assert.equal(
  readDeadline("Submit before the given deadline. The call is opening on 5 May 2027.", now).outcome,
  "unknown",
  "An opening date is not a closing date.",
);
assert.equal(
  readDeadline("Deadline passed. Funded projects commenced on 1 April 2026 and will run until 31 March 2030.", now).outcome,
  "unknown",
  "A project period is not a closing date.",
);
assert.equal(pageText("<style>a{}</style><p>Apply by <b>1 March 2027</b></p><script>x()</script>"), "Apply by 1 March 2027");

console.log("deadline backfill reader tests passed");
