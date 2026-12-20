import assert from "node:assert/strict";
import { grantsNeedingFitReading, isUkGrant, recentlyAttempted, runFitReadingQueue } from "../lib/fit-readings-job";
import { grantsGovRecordText } from "../lib/grants-gov-record";

const now = new Date("2026-12-08T12:00:00Z");
assert.equal(recentlyAttempted({ at: "2026-12-01T00:00:00Z", note: "x" }, now), true);
assert.equal(recentlyAttempted({ at: "2026-10-01T00:00:00Z", note: "x" }, now), false);
assert.equal(recentlyAttempted(null, now), false);
// A Grants.gov page set aside before records could be read is read now, when it has a record number.
const setAside = { at: "2026-12-08T02:35:00Z", note: "page needs scripts to read" };
assert.equal(recentlyAttempted(setAside, now, "https://www.grants.gov/search-results-detail/360541"), false);
assert.equal(recentlyAttempted(setAside, now, "https://www.grants.gov/learn-grants"), true);
assert.equal(recentlyAttempted({ ...setAside, note: "page does not name this grant" }, now, "https://www.grants.gov/search-results-detail/1"), true);

// UK grants: a .uk page, or a UK place in regions or funder locations.
assert.equal(isUkGrant({}, "https://apply-for-innovation-funding.service.gov.uk/competition/1"), true);
assert.equal(isUkGrant({ funderLocations: ["UK"] }, "https://www.ukri.org/opportunity/x"), true);
assert.equal(isUkGrant({ regions: ["Scotland"] }, "https://example.org/fund"), true);
assert.equal(isUkGrant({ funderLocations: ["US"] }, "https://www.nsf.gov/funding/x"), false);
assert.equal(isUkGrant({}, "https://ec.europa.eu/info/funding/x"), false);

// A Grants.gov record becomes labelled text the quote checks can work on.
const text = grantsGovRecordText({
  opportunityTitle: "Small Business Innovation Research",
  opportunityNumber: "SBIR-27-001",
  ost: "POSTED",
  synopsis: {
    agencyName: "National Science Foundation",
    synopsisDesc: "<p>Supports&nbsp;small businesses.</p><p>Phase I awards.</p>",
    applicantTypes: [{ description: "Small businesses" }],
    applicantEligibilityDesc: "Non-domestic (non-U.S.) Entities (Foreign Organization) are not eligible to apply.",
    costSharing: false,
    awardCeiling: "305000",
    awardFloor: "none",
    responseDate: "Mar 4, 2027 12:00:00 AM EST",
  },
});
assert.match(text, /^Opportunity title: Small Business Innovation Research\./);
assert.match(text, /Description: Supports small businesses\. Phase I awards\./);
assert.match(text, /Eligible applicants: Small businesses\./);
assert.match(text, /Foreign Organization\) are not eligible to apply\./);
assert.match(text, /Cost sharing or matching requirement: No\./);
assert.match(text, /Award ceiling: \$305,000\./);
assert.doesNotMatch(text, /Award floor/);
assert.match(text, /Closing date for applications: Mar 4, 2027\./);
// A forecast keeps its facts under "forecast", and the agency on the record itself.
const forecast = grantsGovRecordText({
  opportunityTitle: "Forecast scheme",
  agencyDetails: { agencyName: "Department of Energy" },
  forecast: { forecastDesc: "Coming soon.", estApplicationResponseDate: "Jun 1, 2027 12:00:00 AM EDT", costSharing: true },
});
assert.match(forecast, /Status: Forecasted\./);
assert.match(forecast, /Agency: Department of Energy\./);
assert.match(forecast, /Estimated application due date: Jun 1, 2027\./);
assert.match(forecast, /Cost sharing or matching requirement: Yes\./);
assert.equal(grantsGovRecordText({}), "");

// A stand-in for the database: grants, their intelligence rows, and a record of updates.
const grant = (id: string, name: string, url: string, deadline: string | null, extra: Record<string, unknown> = {}) => ({
  id, name, funder: "A funder", deadline, applicationUrl: url, detailUrl: url, url_status: "live", source: "default", eligibility: "Open to SMEs.", description: "", objectives: "", ...extra,
});
function database(grants: Array<ReturnType<typeof grant>>, criteria: Record<string, Record<string, unknown>>) {
  const updates: Array<{ id: string; value: Record<string, unknown> }> = [];
  const db = {
    from: (table: string) => {
      if (table === "Grant") {
        const q = { select: () => q, gt: () => q, or: () => q, order: () => q, range: async () => ({ data: grants, error: null }) };
        return q;
      }
      return {
        select: () => ({ in: async (_: string, ids: string[]) => ({ data: ids.filter((id) => criteria[id]).map((id) => ({ grant_id: id, extracted_criteria: criteria[id] })), error: null }) }),
        update: (value: { extracted_criteria: Record<string, unknown> }) => ({ eq: async (_: string, id: string) => { updates.push({ id, value: value.extracted_criteria }); return { error: null }; } }),
      };
    },
  };
  return { db, updates };
}

(async () => {
  // An open-all-year scheme (no closing date) is read too; one with no date and no sign of being
  // open all year may already have closed, so it waits.
  {
    const { db } = database(
      [
        grant("rolling", "Rolling business grant", "https://www.ukri.org/opportunity/rolling", null, { deadlineType: "rolling" }),
        grant("undated", "Undated scheme", "https://www.ukri.org/opportunity/undated", null),
      ],
      { rolling: {}, undated: {} },
    );
    const picked = await grantsNeedingFitReading(db, 10);
    assert.deepEqual(picked.map((item) => item.grant.id), ["rolling"]);
  }

  // In closing-date order the US records come first; the batch still puts UK first, then other
  // pages, and Grants.gov records only in the places left.
  const { db } = database(
    [
      grant("us1", "Grants.gov opportunity one", "https://www.grants.gov/search-results-detail/1", "2027-01-10T00:00:00Z"),
      grant("us2", "Grants.gov opportunity two", "https://www.grants.gov/search-results-detail/2", "2027-01-11T00:00:00Z"),
      grant("eu", "Horizon scheme", "https://ec.europa.eu/info/funding/horizon", "2027-01-12T00:00:00Z"),
      grant("uk1", "Smart grant", "https://apply-for-innovation-funding.service.gov.uk/competition/1", "2027-02-01T00:00:00Z"),
      grant("uk2", "Local growth fund", "https://www.ukri.org/opportunity/local-growth", "2027-03-01T00:00:00Z", { funderLocations: ["England"] }),
      grant("read", "Already read scheme", "https://www.ukri.org/opportunity/already-read", "2027-01-01T00:00:00Z"),
      grant("tried", "Tried last week scheme", "https://www.ukri.org/opportunity/tried", "2027-01-01T00:00:00Z"),
      grant("none", "No intelligence row scheme", "https://www.ukri.org/opportunity/none", "2027-01-01T00:00:00Z"),
      grant("noid", "Grants.gov page without a number", "https://www.grants.gov/learn-grants", "2027-01-01T00:00:00Z"),
    ],
    {
      us1: { fitReadingAttempt: { at: new Date().toISOString(), note: "page needs scripts to read" } },
      us2: {},
      eu: {},
      uk1: {},
      uk2: {},
      read: { fitReading: { version: 1 } },
      tried: { fitReadingAttempt: { at: new Date(Date.now() - 7 * 86_400_000).toISOString(), note: "page could not be read" } },
      noid: {},
    },
  );
  assert.deepEqual((await grantsNeedingFitReading(db, 10)).map((item) => item.grant.id), ["uk1", "uk2", "eu", "us1", "us2"]);
  assert.deepEqual((await grantsNeedingFitReading(db, 3)).map((item) => item.grant.id), ["uk1", "uk2", "eu"]);
  assert.deepEqual((await grantsNeedingFitReading(db, 4)).map((item) => item.grant.id), ["uk1", "uk2", "eu", "us1"]);
  assert.deepEqual(((await grantsNeedingFitReading(db, 10)).unreadable ?? []).map((item) => item.grant.id), ["noid"]);

  // Pages with no record to read are recorded as an attempt (no fetch, no model call), keeping other keys.
  const only = database([grant("noid", "Grants.gov page without a number", "https://www.grants.gov/learn-grants", "2027-01-01T00:00:00Z")], { noid: { other: "kept" } });
  const run = await runFitReadingQueue(only.db, { limit: 10 });
  assert.equal(run.checked, 1);
  assert.equal(run.fetched, 0);
  assert.deepEqual(run.notes, { "page needs scripts to read": 1 });
  const saved = only.updates.find((update) => update.id === "noid")!.value;
  assert.equal(saved.other, "kept");
  assert.equal((saved.fitReadingAttempt as { note: string }).note, "page needs scripts to read");

  // A dry run changes nothing.
  only.updates.length = 0;
  await runFitReadingQueue(only.db, { limit: 10, apply: false });
  assert.equal(only.updates.length, 0);
  console.log("fit readings job: ok");
})();
