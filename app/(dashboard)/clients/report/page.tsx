import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download, Trophy } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { homeMembership } from "@/lib/account-type";
import { loadImpactReport, presetPeriod, successRate } from "@/lib/adviser-report";
import { PrintButton } from "@/components/business-check/print-button";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { planAllows } from "@/lib/plan-features";

export const metadata: Metadata = { title: "Results and impact | GrantsCopilot" };
export const dynamic = "force-dynamic";

const PRESETS = [
  ["this-quarter", "This quarter"],
  ["last-quarter", "Last quarter"],
  ["this-year", "This year"],
  ["last-year", "Last year"],
] as const;

const money = (value: number) => `£${Math.round(value).toLocaleString("en-GB")}`;
const rate = (awarded: number, rejected: number) => {
  const value = successRate(awarded, rejected);
  return value == null ? "—" : `${Math.round(value * 100)}%`;
};

/** What the adviser's clients applied for and won, for a period and cohort, to report on. */
export default async function ImpactReportPage({ searchParams }: { searchParams: Promise<{ period?: string; cohort?: string }> }) {
  const params = await searchParams;
  const { user } = await getActiveOrg();
  const own = homeMembership(user.memberships);
  const advised = (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
  const allowed = own?.organisationId ? planAllows(await getOrganisationPlanKey(String(own.organisationId)), "adviser_impact_report") : false;
  if (!allowed) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Link href="/clients" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Clients
        </Link>
        <section className="rounded-2xl border bg-card p-6">
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#071a3a]">
            <Trophy className="h-6 w-6 text-amber-500" aria-hidden="true" /> Results and impact
          </h1>
          <p className="mt-2 text-sm text-[#51627d]">
            Report what your clients applied for and won, by period and cohort: money secured, awards and success rate, ready to print as a PDF or export as CSV for funders and boards.
          </p>
          <p className="mt-3 text-sm font-semibold text-[#071a3a]">The results report is on Pro and Business.</p>
          <Link href="/billing" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">See plans</Link>
        </section>
      </div>
    );
  }
  const preset = PRESETS.some(([key]) => key === params.period) ? params.period! : "this-year";
  const period = presetPeriod(preset);
  const report = own?.organisationId ? await loadImpactReport(String(own.organisationId), advised, period, params.cohort || null) : null;
  const allCohorts = report ? [...new Set(report.rows.map((r) => r.cohort).filter(Boolean))] : [];
  const query = (next: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ period: preset, cohort: params.cohort, ...next }).filter((e): e is [string, string] => Boolean(e[1])));
    return `/clients/report?${q.toString()}`;
  };
  const pill = (active: boolean) => `rounded-lg border px-3 py-1.5 text-sm ${active ? "border-blue-600 bg-blue-600 font-semibold text-white" : "bg-card font-medium hover:bg-muted"}`;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div data-print-hidden className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/clients" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Clients
        </Link>
        {report && report.rows.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <PrintButton />
            <a href={`/api/clients/report/export?${new URLSearchParams(Object.entries({ period: preset, cohort: params.cohort ?? "" }).filter((e) => e[1])).toString()}`} className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-muted">
              <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
            </a>
          </div>
        )}
      </div>
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">
          <Trophy className="h-7 w-7 text-amber-500" aria-hidden="true" /> Results and impact
        </h1>
        <p className="text-sm text-muted-foreground">
          {period.label}
          {params.cohort ? ` · ${params.cohort}` : " · all clients"}. Reported by clients and your team; outcomes aren’t verified with funders.
        </p>
      </header>

      <nav data-print-hidden aria-label="Report period and cohort" className="flex flex-wrap items-center gap-2">
        {PRESETS.map(([key, label]) => (
          <Link key={key} href={query({ period: key })} className={pill(preset === key)}>{label}</Link>
        ))}
        {allCohorts.length > 0 && (
          <>
            <span className="ml-2 text-sm text-muted-foreground">Cohort</span>
            <Link href={query({ cohort: undefined })} className={pill(!params.cohort)}>All</Link>
            {allCohorts.map((c) => (
              <Link key={c} href={query({ cohort: c! })} className={pill(params.cohort === c)}>{c}</Link>
            ))}
          </>
        )}
      </nav>

      {!report || report.rows.length === 0 ? (
        <section className="rounded-2xl border border-dashed bg-card p-6 text-sm text-muted-foreground">No clients yet, so there’s nothing to report.</section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {[
              ["Secured", money(report.totals.amount)],
              ["Awards", String(report.totals.awarded)],
              ["Applications submitted", String(report.totals.submitted)],
              ["Success rate", rate(report.totals.awarded, report.totals.rejected)],
            ].map(([label, value]) => (
              <div key={label} className="print-avoid-break rounded-2xl border bg-card p-3 sm:p-4">
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
                <p className="text-2xl font-bold text-[#071a3a]">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Success rate = awards out of decided applications (awarded or rejected). Shortlisted ones are still open.</p>

          {report.cohorts.length > 0 && !params.cohort && (
            <section aria-labelledby="by-cohort" className="print-avoid-break overflow-x-auto rounded-2xl border bg-card">
              <h2 id="by-cohort" className="px-4 pt-4 text-base font-bold text-[#071a3a]">By cohort</h2>
              <table className="mt-2 w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-[#51627d]">
                  <tr><th scope="col" className="px-4 py-2">Cohort</th><th scope="col" className="px-3 py-2">Clients</th><th scope="col" className="px-3 py-2">Submitted</th><th scope="col" className="px-3 py-2">Awards</th><th scope="col" className="px-3 py-2">Secured</th><th scope="col" className="px-3 py-2">Success</th></tr>
                </thead>
                <tbody className="divide-y">
                  {report.cohorts.map((c) => (
                    <tr key={c.cohort}><td className="px-4 py-2 font-semibold">{c.cohort}</td><td className="px-3 py-2">{c.clients}</td><td className="px-3 py-2">{c.submitted}</td><td className="px-3 py-2">{c.awarded}</td><td className="px-3 py-2">{money(c.amount)}</td><td className="px-3 py-2">{rate(c.awarded, c.rejected)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section aria-labelledby="by-client" className="overflow-x-auto rounded-2xl border bg-card">
            <h2 id="by-client" className="px-4 pt-4 text-base font-bold text-[#071a3a]">By client</h2>
            <table className="mt-2 w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-[#51627d]">
                <tr><th scope="col" className="px-4 py-2">Client</th><th scope="col" className="px-3 py-2">Submitted</th><th scope="col" className="px-3 py-2">Shortlisted</th><th scope="col" className="px-3 py-2">Awards</th><th scope="col" className="px-3 py-2">Secured</th><th scope="col" className="px-3 py-2">Success</th></tr>
              </thead>
              <tbody className="divide-y">
                {report.rows.map((r) => (
                  <tr key={r.profileId} className="print-avoid-break">
                    <td className="px-4 py-2"><span className="font-semibold">{r.name}</span>{r.cohort && <span className="block text-xs text-muted-foreground">{r.cohort}</span>}</td>
                    <td className="px-3 py-2">{r.submitted}</td><td className="px-3 py-2">{r.shortlisted}</td><td className="px-3 py-2">{r.awarded}</td><td className="px-3 py-2">{money(r.amount)}</td><td className="px-3 py-2">{rate(r.awarded, r.rejected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
