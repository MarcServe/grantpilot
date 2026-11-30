import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  Clock,
  ExternalLink,
  Layers,
  MapPin,
  PoundSterling,
  Search,
  Target,
  Timer,
  XCircle,
} from "lucide-react";
import type { EligibleGrant } from "@/components/grants/eligible-grant-card";
import type { FitCheck, FitStatus, TopPickKind } from "@/lib/fit-checks";
import { formatGrantFundingValue } from "@/lib/grant-value";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";

export type MatchOverviewPick = { kind: TopPickKind; grant: EligibleGrant };

export type MatchOverviewProps = {
  picks: MatchOverviewPick[];
  /** Grants scored for this profile so far. */
  checkedCount: number;
  /** Grants in Strong or Within reach in the loaded window. */
  matchedCount: number;
  /** True when more matches exist beyond the loaded window. */
  matchedCountIsMinimum: boolean;
  /** Of the matched grants, how many pass all three checks. */
  allChecksMetCount: number;
  /** Grants still waiting for the full assessment. */
  queuedCount: number;
  needs: {
    fundingTarget: string | null;
    purposes: string[];
    location: string | null;
  };
};

const PICK_COPY: Record<TopPickKind, { label: string; help: string }> = {
  quickest: {
    label: "Quickest application",
    help: "Least application work of your matches: forms, documents and time.",
  },
  local: {
    label: "Best local match",
    help: "The best match tied to your own area.",
  },
  fit: {
    label: "Best fit",
    help: "Closest match between your business and the grant's aims.",
  },
  also: {
    label: "Strong fit",
    help: "Another close match worth a look.",
  },
};

const STATUS_STYLE: Record<FitStatus, { chip: string; icon: string; word: string }> = {
  met: {
    chip: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100",
    icon: "text-emerald-600 dark:text-emerald-400",
    word: "Met",
  },
  check: {
    chip: "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100",
    icon: "text-amber-600 dark:text-amber-400",
    word: "Needs checking",
  },
  fail: {
    chip: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100",
    icon: "text-red-600 dark:text-red-400",
    word: "Fails",
  },
};

function StatusIcon({ status, className = "" }: { status: FitStatus; className?: string }) {
  const Icon = status === "met" ? CheckCircle2 : status === "fail" ? XCircle : CircleHelp;
  return <Icon className={`h-4 w-4 shrink-0 ${STATUS_STYLE[status].icon} ${className}`} aria-hidden="true" />;
}

function FitRow({ label, check }: { label: string; check: FitCheck }) {
  const style = STATUS_STYLE[check.status];
  return (
    <li className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${style.chip}`}>
      <StatusIcon status={check.status} className="mt-0.5" />
      <span className="min-w-0">
        <span className="font-semibold">{label}</span>
        <span className="sr-only"> ({style.word})</span>
        <span className="block text-[13px] leading-snug opacity-90">{check.reason}</span>
      </span>
    </li>
  );
}

function Fact({ icon: Icon, label, value, note }: { icon: typeof Clock; label: string; value: string; note?: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-base font-semibold leading-tight">{value}</div>
        {note && <div className="text-xs text-muted-foreground">{note}</div>}
      </div>
    </div>
  );
}

function fundingLabel(grant: EligibleGrant): string {
  const value = grant.fundingValue
    ? { ...grant.fundingValue, currency: grant.fundingValue.currency ?? grant.currency ?? null }
    : (grant.amount ?? null);
  const text = formatGrantFundingValue(value);
  return text === "Award amount not confirmed" ? "To confirm" : text.replace(/ · verify terms$/, "");
}

function timeLabel(grant: EligibleGrant): string {
  return grant.effort?.estimatedTimeLabel ? `~${grant.effort.estimatedTimeLabel}` : "To confirm";
}

function PickCard({ pick }: { pick: MatchOverviewPick }) {
  const { kind, grant } = pick;
  const copy = PICK_COPY[kind];
  const checks = grant.fitChecks;
  const deadline = grantDeadlineDisplay(grant.deadline);
  const links = resolveGrantSourceLinks(grant);
  const formHref = links.applicationUrl ?? (links.isOfficial ? links.sourceUrl : null);
  const detailHref = `/grants/${grant.grantId}`;

  return (
    <article className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">{copy.label}</span>
            <span className="text-xs text-muted-foreground">{copy.help}</span>
          </div>
          <h3 className="mt-3 text-lg font-bold leading-snug">
            <Link href={detailHref} className="hover:underline">{grant.grantName}</Link>
          </h3>
          <p className="text-sm text-muted-foreground">{grant.funder}</p>
          {checks?.localArea && (
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {checks.localArea}
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <Fact icon={PoundSterling} label="Funding" value={fundingLabel(grant)} />
            <Fact icon={Clock} label="Application time" value={timeLabel(grant)} note="Estimated preparation" />
            <Fact icon={Timer} label="Deadline" value={deadline.date} note={deadline.urgency} />
          </div>

          {checks && (
            <ul className="mt-4 grid gap-2 sm:grid-cols-3" aria-label="Fit checks">
              <FitRow label="Company" check={checks.company} />
              <FitRow label="Funding" check={checks.funding} />
              <FitRow label="Terms" check={checks.terms} />
            </ul>
          )}
        </div>

        <div className="flex shrink-0 flex-row items-center gap-4 lg:w-52 lg:flex-col lg:items-stretch lg:gap-3">
          <div className="flex items-baseline gap-2 lg:flex-col lg:gap-0">
            <span className="text-3xl font-bold tracking-tight text-blue-700 dark:text-blue-300">{Math.round(grant.score)}%</span>
            <span className="text-xs text-muted-foreground">purpose fit</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Link
              href={detailHref}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Review requirements <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {formHref ? (
              <a
                href={formHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-600 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
              >
                {links.applicationUrl ? "View form" : "View funder page"} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <p className="text-center text-xs text-muted-foreground">Form link not yet verified</p>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function StatTile({ icon: Icon, label, value, children }: { icon: typeof Search; label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-3 rounded-2xl border bg-card p-3 sm:p-4">
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:flex dark:bg-blue-950/50 dark:text-blue-300">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</div>
        <div className="truncate text-xl font-bold leading-tight tracking-tight sm:text-2xl">{value}</div>
        {children && <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}

export function MatchOverview({
  picks,
  checkedCount,
  matchedCount,
  matchedCountIsMinimum,
  allChecksMetCount,
  queuedCount,
  needs,
}: MatchOverviewProps) {
  const bestFit = [...picks].sort((a, b) => b.grant.score - a.grant.score)[0]?.grant;
  const quickest = picks.find((pick) => pick.kind === "quickest")?.grant
    ?? [...picks].sort((a, b) => (a.grant.effort?.estimatedMinutes ?? Infinity) - (b.grant.effort?.estimatedMinutes ?? Infinity))[0]?.grant;
  const needChips = [
    needs.fundingTarget ? { icon: Target, text: needs.fundingTarget } : null,
    needs.purposes.length > 0
      ? { icon: Layers, text: needs.purposes.slice(0, 2).join(" + ") + (needs.purposes.length > 2 ? ` + ${needs.purposes.length - 2} more` : "") }
      : null,
    needs.location ? { icon: MapPin, text: needs.location } : null,
  ].filter((chip): chip is { icon: typeof Target; text: string } => chip != null);

  return (
    <section aria-labelledby="match-overview-title" className="mb-6">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <StatTile icon={Search} label="Grants checked" value={checkedCount.toLocaleString("en-GB")}>
          Scored against your business
        </StatTile>
        <StatTile icon={Layers} label="Grants matched" value={`${matchedCount}${matchedCountIsMinimum ? "+" : ""}`}>
          {allChecksMetCount} {allChecksMetCount === 1 ? "meets" : "meet"} all three fit checks
        </StatTile>
        <StatTile icon={Target} label="Best purpose fit" value={bestFit ? `${Math.round(bestFit.score)}%` : "None yet"}>
          {bestFit ? bestFit.grantName : "No grant fits well enough today"}
        </StatTile>
        <StatTile icon={Timer} label="Quickest application" value={quickest?.effort?.estimatedTimeLabel ? `~${quickest.effort.estimatedTimeLabel}` : "None yet"}>
          {quickest ? quickest.grantName : "Shown when you have a match"}
        </StatTile>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border bg-card px-4 py-3 text-sm">
        <span className="font-semibold">Your need</span>
        {needChips.length > 0 ? (
          needChips.map((chip) => (
            <span key={chip.text} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100">
              <chip.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{chip.text}</span>
            </span>
          ))
        ) : (
          <span className="text-muted-foreground">Not set yet</span>
        )}
        <Link href="/profile" className="ml-auto text-sm font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">
          Edit
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-2">
        <h2 id="match-overview-title" className="text-xl font-bold tracking-tight">
          {picks.length > 0 ? `Your top ${picks.length === 1 ? "match" : picks.length}` : "No strong matches today"}
        </h2>
        {queuedCount > 0 && (
          <p className="text-xs text-muted-foreground" role="status">
            Still assessing {queuedCount.toLocaleString("en-GB")} more {queuedCount === 1 ? "grant" : "grants"} in the background.
          </p>
        )}
      </div>

      {picks.length > 0 ? (
        <>
          <div className="mt-3 space-y-3">
            {picks.map((pick) => (
              <PickCard key={pick.grant.grantId} pick={pick} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><StatusIcon status="met" /> Met</span>
            <span className="inline-flex items-center gap-1"><StatusIcon status="check" /> Needs checking</span>
            <span className="inline-flex items-center gap-1"><StatusIcon status="fail" /> Fails</span>
            <span>Purpose fit is not confirmed eligibility. Times are preparation estimates. Always check the funder&apos;s own rules.</span>
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-2xl border border-dashed bg-card p-6">
          <p className="max-w-2xl text-sm text-muted-foreground">
            Nothing we hold fits your business well enough to recommend right now. We would rather show you nothing than
            send you grants that waste your time. New grants are checked every day, and you will only hear from us when
            one is a real match.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/profile" className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Sharpen your Business DNA <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/grants" className="inline-flex items-center rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-muted">
              Browse the Grant Library
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
