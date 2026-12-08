import { Building2, ChevronDown, Clock, Layers, MapPin, PoundSterling, Tag, Timer, Users } from "lucide-react";
import { STATUS_STYLE, StatusIcon } from "@/components/grants/match-overview";
import type { FitCheck, FitChecks, FitStatus } from "@/lib/fit-checks";

function Fact({ icon: Icon, label, value, note, urgent }: { icon: typeof Clock; label: string; value: string | null; note?: string | null; urgent?: boolean }) {
  if (!value) return null;
  return (
    <div className={`flex min-w-0 items-start gap-3 rounded-xl border p-3 ${urgent ? "border-amber-300 bg-amber-50" : "bg-card"}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className="text-lg font-bold leading-tight text-[#071a3a] [overflow-wrap:anywhere]">{value}</div>
        {note && <div className="text-xs text-muted-foreground">{note}</div>}
      </div>
    </div>
  );
}

function CheckCard({ label, check }: { label: string; check: FitCheck }) {
  return (
    <li className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${STATUS_STYLE[check.status].chip}`}>
      <StatusIcon status={check.status} className="mt-0.5" />
      <span className="min-w-0">
        <span className="font-semibold">{label}</span>
        <span className="sr-only"> ({STATUS_STYLE[check.status].word})</span>
        <span className="block text-xs leading-snug opacity-90">{check.reason}</span>
      </span>
    </li>
  );
}

function verdict(checks: FitChecks): { status: FitStatus; text: string } {
  if (checks.funding.status === "fail") return { status: "fail", text: "Funding gap" };
  if (checks.terms.status === "fail") return { status: "fail", text: "Terms don't fit" };
  if (checks.company.status === "fail") return { status: "fail", text: "Company doesn't qualify" };
  if (checks.metCount === 3) return { status: "met", text: "All three checks met" };
  return { status: "check", text: "Fit needs checks" };
}

export type GrantSummaryProps = {
  name: string;
  funder?: string | null;
  funding: string | null;
  time: string | null;
  /** Why, for this business: "You have the pitch deck it asks for". */
  timeNote?: string | null;
  deadline: { date: string | null; note?: string | null; urgent?: boolean };
  score: number | null;
  checks: FitChecks | null;
  /** Leave the key fit items out when the page shows the full area grid underneath. */
  hideKeyItems?: boolean;
  /** The primary and secondary buttons. */
  actions: React.ReactNode;
};

/** The top of a grant page: what it is, the three facts, the fit checks and what to do next. */
export function GrantSummary({ name, funder, funding, time, timeNote, deadline, score, checks, hideKeyItems = false, actions }: GrantSummaryProps) {
  const summary = checks ? verdict(checks) : null;
  const metItems = checks?.keyItems.filter((item) => item.status === "met").length ?? 0;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-[#071a3a] [overflow-wrap:anywhere] sm:text-[28px]">{name}</h1>
          {funder && (
            <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
              <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" /> {funder}
            </p>
          )}
        </div>
        {score != null && (
          <div className="flex shrink-0 items-center gap-3 rounded-xl bg-blue-50 px-4 py-2.5">
            <span className="text-3xl font-bold tracking-tight text-blue-700">{Math.round(score)}%</span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-blue-700">Name match</span>
              <span className="block text-xs text-muted-foreground">Purpose alignment only</span>
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-3">
        <Fact icon={PoundSterling} label="Funding" value={funding} />
        <Fact icon={Clock} label="Application time" value={time} note={timeNote ?? "Estimated preparation"} />
        <Fact icon={Timer} label="Deadline" value={deadline.date} note={deadline.note} urgent={deadline.urgent} />
      </div>

      {checks && summary && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-base font-bold text-[#071a3a]">Does it fit you?</h2>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[summary.status].chip}`}>
              <StatusIcon status={summary.status} className="h-3.5 w-3.5" /> {summary.text}
            </span>
          </div>
          <ul className="mt-2 grid gap-2 sm:grid-cols-3">
            <CheckCard label="Company" check={checks.company} />
            <CheckCard label="Funding" check={checks.funding} />
            <CheckCard label="Terms" check={checks.terms} />
          </ul>
          {!hideKeyItems && (
            <>
          <p className="mt-3 text-xs font-medium text-blue-700">
            Key fit items: {metItems} of {checks.keyItems.length} met
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Key fit items">
            {checks.keyItems.map((item) => (
              <li key={item.label} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[item.status].soft}`}>
                <StatusIcon status={item.status} className="h-3.5 w-3.5" />
                {item.label}
                <span className="sr-only"> ({STATUS_STYLE[item.status].word})</span>
              </li>
            ))}
          </ul>
            </>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">{actions}</div>
    </section>
  );
}

/** A section that starts folded, so long funder text does not push the page down. */
export function GrantSection({ title, hint, defaultOpen = false, children }: { title: string; hint?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border bg-card shadow-sm" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3.5 hover:bg-muted/60 sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-base font-bold text-[#071a3a]">{title}</span>
          {hint && <span className="block truncate text-sm text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="min-w-0 border-t px-4 py-4 sm:px-6">{children}</div>
    </details>
  );
}

/** What a tag describes decides its colour, so a reader can scan by kind. */
export type GrantTagKind = "place" | "sector" | "applicant" | "type";

const TAG_STYLE: Record<GrantTagKind, { chip: string; icon: typeof MapPin; label: string }> = {
  place: { chip: "border-sky-200 bg-sky-50 text-sky-900", icon: MapPin, label: "Where" },
  sector: { chip: "border-violet-200 bg-violet-50 text-violet-900", icon: Layers, label: "Sector" },
  applicant: { chip: "border-teal-200 bg-teal-50 text-teal-900", icon: Users, label: "Who can apply" },
  type: { chip: "border-[#1d3a6b] bg-[#1d3a6b] text-white", icon: Tag, label: "Type" },
};

export function GrantTag({ kind, children }: { kind: GrantTagKind; children: React.ReactNode }) {
  const style = TAG_STYLE[kind];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.chip}`}>
      <style.icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="sr-only">{style.label}: </span>
      {children}
    </span>
  );
}

/** A one-line key so the tag colours can be read without guessing. */
export function GrantTagKey({ kinds }: { kinds: GrantTagKind[] }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
      {kinds.map((kind) => {
        const style = TAG_STYLE[kind];
        return (
          <span key={kind} className="inline-flex items-center gap-1">
            <span className={`h-2.5 w-2.5 rounded-full border ${style.chip}`} />
            {style.label}
          </span>
        );
      })}
    </p>
  );
}
