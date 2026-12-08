import assert from "node:assert/strict";
import { TIME_BANDS, bandForLabel, isMissingTimeReportTable, isTimeBand, labelForBand, summariseTimeReports } from "../lib/application-time";
import { timeRangeLabel } from "../lib/grant-effort";

// Every label the estimate can show has a band, so estimates and reports compare one to one.
for (const minutes of [15, 30, 45, 60, 90, 120, 180, 240, 300, 480, 900]) {
  assert.ok(bandForLabel(timeRangeLabel(minutes)), `no band for ${timeRangeLabel(minutes)}`);
}
assert.equal(TIME_BANDS.length, 6);
assert.equal(bandForLabel("1–2 hours"), "1_2h");
assert.equal(bandForLabel("~1h 45m"), null, "old labels are not compared");
assert.equal(labelForBand("day_plus"), "A day or more");
assert.ok(isTimeBand("half_day"));
assert.ok(!isTimeBand("forever"));

// Comparing estimates with reports.
const summary = summariseTimeReports([
  { reported_band: "under_30", estimate_label: "Under 30 min" }, // exact
  { reported_band: "under_30", estimate_label: "Under an hour" }, // one band over
  { reported_band: "day_plus", estimate_label: "2–4 hours" }, // two bands under
  { reported_band: "1_2h", estimate_label: null }, // no estimate: counted, not compared
  { reported_band: "nonsense", estimate_label: "Under 30 min" }, // ignored
]);
assert.equal(summary.reports, 5);
assert.equal(summary.compared, 3);
assert.equal(summary.exact, 1);
assert.equal(summary.withinOne, 2);
assert.equal(summary.over, 1);
assert.equal(summary.under, 1);
assert.deepEqual(summary.matrix.map((row) => [row.estimate, row.total]), [["under_30", 1], ["under_1h", 1], ["2_4h", 1]]);
assert.equal(summary.matrix.find((row) => row.estimate === "2_4h")!.counts.day_plus, 1);

// The question stays hidden until the table exists.
assert.ok(isMissingTimeReportTable({ code: "42P01", message: 'relation "ApplicationTimeReport" does not exist' }));
assert.ok(isMissingTimeReportTable({ code: "PGRST205", message: "Could not find the table 'public.ApplicationTimeReport' in the schema cache" }));
assert.ok(!isMissingTimeReportTable({ code: "23505", message: "duplicate key" }));
assert.ok(!isMissingTimeReportTable(null));

console.log("application time: ok");
