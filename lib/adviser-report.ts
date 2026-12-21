/**
 * Results and impact: what an adviser's clients applied for and won in a period, per client and
 * per cohort. Outcomes are what clients and the adviser's team recorded, not verified by funders.
 */
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadClientProfileList } from "@/lib/adviser-clients";
import { csvCell } from "@/lib/adviser-clients";

export type ReportPeriod = { from: string; to: string };
export type ReportRow = {
  profileId: string;
  name: string;
  cohort: string | null;
  submitted: number;
  shortlisted: number;
  awarded: number;
  rejected: number;
  amount: number;
};
export type ReportTotals = Omit<ReportRow, "profileId" | "name" | "cohort"> & { clients: number; successRate: number | null };
export type ImpactReport = { period: ReportPeriod; rows: ReportRow[]; cohorts: Array<ReportTotals & { cohort: string }>; totals: ReportTotals };

export type ReportInputs = {
  clients: Array<{ profileId: string; name: string; cohort: string | null }>;
  applications: Array<{ profileId: string; status: string; submittedAt: string | null }>;
  outcomes: Array<{ profileId: string; outcome: string; awardedAmount: number | null; reportedAt: string | null }>;
};

const within = (iso: string | null, period: ReportPeriod) => Boolean(iso) && iso! >= period.from && iso! < period.to;

/** Awarded out of decided (awarded or rejected); null when nothing has been decided yet. */
export function successRate(awarded: number, rejected: number): number | null {
  const decided = awarded + rejected;
  return decided === 0 ? null : awarded / decided;
}

function total(rows: ReportRow[]): ReportTotals {
  const sum = (key: keyof Pick<ReportRow, "submitted" | "shortlisted" | "awarded" | "rejected" | "amount">) => rows.reduce((acc, row) => acc + row[key], 0);
  const awarded = sum("awarded");
  const rejected = sum("rejected");
  return { clients: rows.length, submitted: sum("submitted"), shortlisted: sum("shortlisted"), awarded, rejected, amount: sum("amount"), successRate: successRate(awarded, rejected) };
}

export function buildImpactReport(input: ReportInputs, period: ReportPeriod, cohort?: string | null): ImpactReport {
  const clients = cohort ? input.clients.filter((c) => c.cohort === cohort) : input.clients;
  const rows: ReportRow[] = clients.map((c) => {
    const apps = input.applications.filter((a) => a.profileId === c.profileId && a.status === "SUBMITTED" && within(a.submittedAt, period));
    const outs = input.outcomes.filter((o) => o.profileId === c.profileId && within(o.reportedAt, period));
    const awarded = outs.filter((o) => o.outcome === "awarded");
    return {
      profileId: c.profileId,
      name: c.name,
      cohort: c.cohort,
      submitted: apps.length,
      shortlisted: outs.filter((o) => o.outcome === "shortlisted").length,
      awarded: awarded.length,
      rejected: outs.filter((o) => o.outcome === "rejected").length,
      amount: awarded.reduce((acc, o) => acc + (Number(o.awardedAmount) || 0), 0),
    };
  });
  rows.sort((a, b) => b.amount - a.amount || b.awarded - a.awarded || b.submitted - a.submitted || a.name.localeCompare(b.name));
  const cohortNames = [...new Set(rows.map((r) => r.cohort).filter((c): c is string => Boolean(c)))].sort();
  return {
    period,
    rows,
    cohorts: cohortNames.map((name) => ({ cohort: name, ...total(rows.filter((r) => r.cohort === name)) })),
    totals: total(rows),
  };
}

/** Preset periods, as [from, to) in UTC: this quarter, last quarter, this year, last year. */
export function presetPeriod(preset: string, now: Date = new Date()): ReportPeriod & { label: string } {
  const y = now.getUTCFullYear();
  const q = Math.floor(now.getUTCMonth() / 3);
  const iso = (year: number, month: number) => new Date(Date.UTC(year, month, 1)).toISOString();
  if (preset === "last-quarter") {
    const lq = q === 0 ? 3 : q - 1;
    const ly = q === 0 ? y - 1 : y;
    return { from: iso(ly, lq * 3), to: iso(ly, lq * 3 + 3), label: `Q${lq + 1} ${ly}` };
  }
  if (preset === "this-year") return { from: iso(y, 0), to: iso(y + 1, 0), label: `${y}` };
  if (preset === "last-year") return { from: iso(y - 1, 0), to: iso(y, 0), label: `${y - 1}` };
  return { from: iso(y, q * 3), to: iso(y, q * 3 + 3), label: `Q${q + 1} ${y}` };
}

export function reportCsv(report: ImpactReport): string {
  const header = ["Client", "Cohort", "Applications submitted", "Shortlisted", "Awarded", "Rejected", "Amount awarded (£)", "Success rate"];
  const rate = (awarded: number, rejected: number) => {
    const value = successRate(awarded, rejected);
    return value == null ? "" : `${Math.round(value * 100)}%`;
  };
  const lines = report.rows.map((r) => [r.name, r.cohort ?? "", r.submitted, r.shortlisted, r.awarded, r.rejected, Math.round(r.amount), rate(r.awarded, r.rejected)].map(csvCell).join(","));
  const t = report.totals;
  lines.push(["All clients", "", t.submitted, t.shortlisted, t.awarded, t.rejected, Math.round(t.amount), rate(t.awarded, t.rejected)].map(csvCell).join(","));
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}

export async function loadImpactReport(organisationId: string, advisedOrganisationIds: string[], period: ReportPeriod, cohort?: string | null): Promise<ImpactReport> {
  const profiles = await loadClientProfileList(organisationId, advisedOrganisationIds);
  const ids = profiles.map((p) => p.id);
  const db = getSupabaseAdmin();
  const part = async <T,>(run: (slice: string[]) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await run(ids.slice(i, i + 200));
      if (!error) out.push(...((data ?? []) as T[]));
    }
    return out;
  };
  const [applications, outcomes, notes] = await Promise.all([
    part<ReportInputs["applications"][number]>((s) => db.from("Application").select("profileId, status, submittedAt").in("profileId", s)),
    part<{ profileId: string; outcome: string; awardedAmount: number | null; reportedAt: string | null; createdAt: string }>((s) => db.from("ApplicationOutcome").select("profileId, outcome, awardedAmount, reportedAt, createdAt").in("profileId", s)),
    part<{ profile_id: string; cohort: string | null }>((s) => db.from("adviser_clients").select("profile_id, cohort").eq("adviser_org_id", organisationId).in("profile_id", s)),
  ]);
  const cohortBy = new Map(notes.map((n) => [n.profile_id, n.cohort]));
  return buildImpactReport(
    {
      clients: profiles.map((p) => ({ profileId: p.id, name: p.businessName?.trim() || "Unnamed client", cohort: cohortBy.get(p.id) ?? null })),
      applications,
      outcomes: outcomes.map((o) => ({ ...o, reportedAt: o.reportedAt ?? o.createdAt })),
    },
    period,
    cohort,
  );
}
