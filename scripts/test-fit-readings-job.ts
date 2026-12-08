import assert from "node:assert/strict";
import { grantsNeedingFitReading, recentlyAttempted, runFitReadingQueue } from "../lib/fit-readings-job";

const now = new Date("2026-12-08T12:00:00Z");
assert.equal(recentlyAttempted({ at: "2026-12-01T00:00:00Z", note: "x" }, now), true);
assert.equal(recentlyAttempted({ at: "2026-10-01T00:00:00Z", note: "x" }, now), false);
assert.equal(recentlyAttempted(null, now), false);

// A stand-in for the database: grants, their intelligence rows, and a record of updates.
const grant = (id: string, name: string, url: string, deadline = "2027-03-01T00:00:00Z") => ({
  id, name, funder: "Innovate UK", deadline, applicationUrl: url, detailUrl: url, url_status: "live", source: "default", eligibility: "Open to UK SMEs.", description: "", objectives: "",
});
const grants = [
  grant("a", "Grants.gov opportunity one", "https://www.grants.gov/search-results-detail/1"),
  grant("b", "Already read scheme", "https://www.ukri.org/opportunity/already-read"),
  grant("c", "Tried last week scheme", "https://www.ukri.org/opportunity/tried"),
  grant("d", "No intelligence row scheme", "https://www.ukri.org/opportunity/none"),
  grant("e", "Grants.gov opportunity two", "https://www.grants.gov/search-results-detail/2"),
];
const criteria: Record<string, Record<string, unknown>> = {
  a: { name: "a" },
  b: { fitReading: { version: 1 } },
  c: { fitReadingAttempt: { at: new Date(Date.now() - 7 * 86_400_000).toISOString(), note: "page could not be read" } },
  e: { name: "e", other: "kept" },
};
const updates: Array<{ id: string; value: Record<string, unknown> }> = [];
const db = {
  from: (table: string) => {
    if (table === "Grant") {
      const q = { select: () => q, gt: () => q, order: () => q, range: async () => ({ data: grants, error: null }) };
      return q;
    }
    return {
      select: () => ({ in: async (_: string, ids: string[]) => ({ data: ids.filter((id) => criteria[id]).map((id) => ({ grant_id: id, extracted_criteria: criteria[id] })), error: null }) }),
      update: (value: { extracted_criteria: Record<string, unknown> }) => ({ eq: async (_: string, id: string) => { updates.push({ id, value: value.extracted_criteria }); return { error: null }; } }),
    };
  },
};

(async () => {
  // Only grants with an intelligence row, no reading and no recent attempt are picked.
  const picked = await grantsNeedingFitReading(db, 10);
  // Script-only pages are set aside, never taking a place in the batch.
  assert.deepEqual(picked.map((item) => item.grant.id), []);
  assert.deepEqual((picked.unreadable ?? []).map((item) => item.grant.id).sort(), ["a", "e"]);

  // Pages that need scripts are recorded as an attempt (no fetch, no model call), keeping other keys.
  const run = await runFitReadingQueue(db, { limit: 10 });
  assert.equal(run.checked, 2);
  assert.equal(run.fetched, 0);
  assert.equal(run.read, 0);
  assert.deepEqual(run.notes, { "page needs scripts to read": 2 });
  const e = updates.find((update) => update.id === "e")!.value;
  assert.equal(e.other, "kept");
  assert.equal((e.fitReadingAttempt as { note: string }).note, "page needs scripts to read");

  // A dry run changes nothing.
  updates.length = 0;
  await runFitReadingQueue(db, { limit: 10, apply: false });
  assert.equal(updates.length, 0);
  console.log("fit readings job: ok");
})();
