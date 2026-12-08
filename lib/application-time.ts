/**
 * Real application times, reported by businesses after submitting, on the same scale as the
 * "Time to apply" estimate, so the two can be compared.
 */

export const TIME_BANDS = [
  { key: "under_30", label: "Under 30 min" },
  { key: "under_1h", label: "Under an hour" },
  { key: "1_2h", label: "1–2 hours" },
  { key: "2_4h", label: "2–4 hours" },
  { key: "half_day", label: "Half a day" },
  { key: "day_plus", label: "A day or more" },
] as const;

export type TimeBand = (typeof TIME_BANDS)[number]["key"];

export function isTimeBand(value: unknown): value is TimeBand {
  return TIME_BANDS.some((band) => band.key === value);
}

/** The band an estimate label falls in ("1–2 hours" → "1_2h"), or null for an unknown label. */
export function bandForLabel(label?: string | null): TimeBand | null {
  return TIME_BANDS.find((band) => band.label === label)?.key ?? null;
}

export function labelForBand(band: TimeBand): string {
  return TIME_BANDS.find((item) => item.key === band)!.label;
}

/** Position on the scale, 0 (under 30 min) to 5 (a day or more). */
export function bandIndex(band: TimeBand): number {
  return TIME_BANDS.findIndex((item) => item.key === band);
}

/** True when the reports table is missing (migration 075 not run yet). */
export function isMissingTimeReportTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const message = error.message ?? "";
  return error.code === "42P01" || error.code === "PGRST205" || (/ApplicationTimeReport/.test(message) && /does not exist|not find|schema cache/i.test(message));
}

export type TimeReportRow = { reported_band: string; estimate_label: string | null };

export type TimeAccuracy = {
  reports: number;
  compared: number;
  exact: number;
  withinOne: number;
  /** Estimates higher than reality, and lower. */
  over: number;
  under: number;
  /** Rows: estimate band → how many reports fell in each real band. */
  matrix: Array<{ estimate: TimeBand; counts: Record<TimeBand, number>; total: number }>;
};

/** How the estimates compare with what businesses reported. */
export function summariseTimeReports(rows: TimeReportRow[]): TimeAccuracy {
  const empty = () => Object.fromEntries(TIME_BANDS.map((band) => [band.key, 0])) as Record<TimeBand, number>;
  const matrix = new Map<TimeBand, Record<TimeBand, number>>();
  let compared = 0, exact = 0, withinOne = 0, over = 0, under = 0;
  for (const row of rows) {
    if (!isTimeBand(row.reported_band)) continue;
    const estimate = bandForLabel(row.estimate_label);
    if (!estimate) continue;
    compared++;
    const gap = bandIndex(estimate) - bandIndex(row.reported_band);
    if (gap === 0) exact++;
    if (Math.abs(gap) <= 1) withinOne++;
    if (gap > 0) over++;
    if (gap < 0) under++;
    const counts = matrix.get(estimate) ?? empty();
    counts[row.reported_band]++;
    matrix.set(estimate, counts);
  }
  return {
    reports: rows.length,
    compared,
    exact,
    withinOne,
    over,
    under,
    matrix: TIME_BANDS.filter((band) => matrix.has(band.key)).map((band) => {
      const counts = matrix.get(band.key)!;
      return { estimate: band.key, counts, total: Object.values(counts).reduce((sum, n) => sum + n, 0) };
    }),
  };
}
