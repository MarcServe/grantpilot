import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  Clock,
  Dna,
  FileText,
  Layers,
  Library,
  PoundSterling,
  Search,
  Sparkles,
  Timer,
} from "lucide-react";
import {
  PICK_COPY,
  STATUS_STYLE,
  StatTile,
  StatusIcon,
  fundingLabel,
  timeLabel,
  type MatchOverviewPick,
} from "@/components/grants/match-overview";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import type { FitCheck } from "@/lib/fit-checks";

export type ApplicationProgress = { draft: number; inReview: number; submitted: number };

export type FundingDashboardProps = {
  displayName: string;
  /**
   * The parts that need the match calculation. They arrive as their own streamed pieces
   * (wrapped in Suspense by the page), so the rest of the dashboard shows straight away.
   */
  topOptions: ReactNode;
  matchTiles: ReactNode;
  deadlineTile: ReactNode;
  progress: ApplicationProgress;
  /** The soonest closing date among the top options, already formatted. */
};

/** The list of top options, or the empty state when nothing fits well enough. */
export function TopOptionsBody({ picks }: { picks: MatchOverviewPick[] }) {
  return picks.length > 0 ? (
    <>
      <ul className="divide-y">
        {picks.map((pick) => (
          <OptionRow key={pick.grant.grantId} pick={pick} />
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-1 pt-2 text-xs text-muted-foreground sm:px-2">
        <span className="inline-flex items-center gap-1"><StatusIcon status="met" /> Met</span>
        <span className="inline-flex items-center gap-1"><StatusIcon status="check" /> Needs checking</span>
        <span className="inline-flex items-center gap-1"><StatusIcon status="fail" /> Fails</span>
        <span>Purpose fit is not confirmed eligibility.</span>
      </p>
    </>
  ) : (
    <div className="px-1 py-6 sm:px-2">
      <p className="text-base font-semibold text-[#071a3a]">No strong matches today</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        Nothing fits your business well enough to recommend right now. You will only hear from us when something does.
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
  );
}

/** Shown while the top options are worked out. */
export function TopOptionsSkeleton() {
  return (
    <div className="space-y-3 px-1 py-2 sm:px-2" role="status" aria-label="Finding your top funding options">
      {[0, 1, 2].map((row) => (
        <div key={row} className="space-y-2 border-b pb-3 last:border-b-0">
          <div className="h-4 w-2/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="flex gap-2">
            <div className="h-6 w-20 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
            <div className="h-6 w-20 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
          </div>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Finding your top funding options…</p>
    </div>
  );
}

/** "Grants searched" and "Grants matched". */
export function MatchCountTiles({ checkedCount, matchedCount, matchedCountIsMinimum, allChecksMetCount }: {
  checkedCount: number;
  matchedCount: number;
  matchedCountIsMinimum: boolean;
  allChecksMetCount: number;
}) {
  return (
    <>
      <StatTile icon={Search} label="Grants searched" value={checkedCount.toLocaleString("en-GB")} href="/grants">
        Scored against your business
      </StatTile>
      <StatTile icon={Layers} label="Grants matched" value={`${matchedCount}${matchedCountIsMinimum ? "+" : ""}`} href="/grants/eligible">
        {allChecksMetCount} {allChecksMetCount === 1 ? "meets" : "meet"} all fit checks
      </StatTile>
    </>
  );
}

export function NextDeadlineTile({ nextDeadline }: { nextDeadline: { date: string; note: string; grantId: string } | null }) {
  return (
    <StatTile
      icon={Timer}
      label="Next deadline"
      value={nextDeadline?.date ?? "None"}
      href={nextDeadline ? `/grants/${nextDeadline.grantId}?from=dashboard` : "/grants/eligible"}
    >
      {nextDeadline?.note ?? "Among your top options"}
    </StatTile>
  );
}

/** A tile's shape while its number is worked out. */
export function StatTileSkeleton({ label }: { label: string }) {
  return (
    <div className="flex min-w-0 gap-3 rounded-2xl border bg-card p-3 sm:p-4" role="status" aria-label={`Loading ${label.toLowerCase()}`}>
      <span className="hidden h-10 w-10 shrink-0 animate-pulse rounded-xl bg-muted motion-reduce:animate-none sm:block" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</div>
        <div className="mt-1 h-6 w-16 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        <div className="mt-1.5 h-3 w-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function CheckChip({ label, check }: { label: string; check: FitCheck }) {
  return (
    <span
      title={check.reason}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[check.status].chip}`}
    >
      <StatusIcon status={check.status} className="h-3.5 w-3.5" />
      {label}
      <span className="sr-only">: {STATUS_STYLE[check.status].word}. {check.reason}</span>
    </span>
  );
}

/** One of the top options: what it is, the facts, the three checks and the score. */
function OptionRow({ pick }: { pick: MatchOverviewPick }) {
  const { grant, kind } = pick;
  const checks = grant.fitChecks;
  const deadline = grantDeadlineDisplay(grant.deadline, undefined, { openAllYear: grant.openAllYear });
  const facts = [
    fundingLabel(grant) ? { icon: PoundSterling, text: fundingLabel(grant)! } : null,
    timeLabel(grant) ? { icon: Clock, text: timeLabel(grant)! } : null,
    deadline.date ? { icon: Timer, text: deadline.date } : null,
  ].filter((fact): fact is { icon: typeof Clock; text: string } => fact != null);

  return (
    <li>
      <Link
        href={`/grants/${grant.grantId}?from=dashboard`}
        className="group flex min-w-0 items-center gap-3 rounded-xl px-1 py-3 sm:gap-4 transition-colors hover:bg-blue-50/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 sm:px-4"
      >
        <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:flex">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-blue-700">{PICK_COPY[kind].label}</span>
          <span className="block truncate text-base font-bold leading-snug text-[#071a3a]">{grant.grantName}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            {facts.map((fact) => (
              <span key={fact.text} className="inline-flex items-center gap-1">
                <fact.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {fact.text}
              </span>
            ))}
          </span>
          {checks && (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              <CheckChip label="Company" check={checks.company} />
              <CheckChip label="Funding" check={checks.funding} />
              <CheckChip label="Terms" check={checks.terms} />
            </span>
          )}
        </span>
        <span className="shrink-0 rounded-xl bg-emerald-50 px-2 py-2 text-center sm:px-3">
          <span className="block text-xl font-bold leading-none text-emerald-800">{Math.round(grant.score)}%</span>
          <span className="block text-[11px] font-medium text-emerald-800">Purpose fit</span>
        </span>
        <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
      </Link>
    </li>
  );
}

const PROGRESS_SEGMENTS: Array<{ key: keyof ApplicationProgress; label: string; colour: string; dot: string }> = [
  { key: "draft", label: "Draft", colour: "#2f6df0", dot: "bg-[#2f6df0]" },
  { key: "inReview", label: "In review", colour: "#f59e0b", dot: "bg-amber-500" },
  { key: "submitted", label: "Submitted", colour: "#10b981", dot: "bg-emerald-500" },
];

/** A ring showing how the user's applications split across the three stages. */
function ProgressRing({ progress }: { progress: ApplicationProgress }) {
  const total = progress.draft + progress.inReview + progress.submitted;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const lead =
    progress.inReview > 0
      ? { value: progress.inReview, label: "In review" }
      : progress.draft > 0
        ? { value: progress.draft, label: progress.draft === 1 ? "Draft" : "Drafts" }
        : { value: progress.submitted, label: "Submitted" };

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 140 140" className="h-40 w-40" role="img" aria-label={`Applications: ${progress.draft} draft, ${progress.inReview} in review, ${progress.submitted} submitted`}>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#e6edf8" strokeWidth="14" />
        {total > 0 &&
          PROGRESS_SEGMENTS.map((segment) => {
            const length = (progress[segment.key] / total) * circumference;
            const dash = `${length} ${circumference - length}`;
            const node = (
              <circle
                key={segment.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={segment.colour}
                strokeWidth="14"
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
              />
            );
            offset += length;
            return length > 0 ? node : null;
          })}
        <text x="70" y="68" textAnchor="middle" className="fill-[#071a3a] text-[30px] font-bold">{total > 0 ? lead.value : 0}</text>
        <text x="70" y="88" textAnchor="middle" className="fill-[#51627d] text-[12px] font-medium">{total > 0 ? lead.label : "Applications"}</text>
      </svg>
      <ul className="mt-3 w-full space-y-1.5">
        {PROGRESS_SEGMENTS.map((segment) => (
          <li key={segment.key} className="flex items-center justify-between text-sm">
            <span className="inline-flex items-center gap-2 font-medium text-[#243a5a]">
              <span className={`h-2.5 w-2.5 rounded-full ${segment.dot}`} aria-hidden="true" />
              {segment.label}
            </span>
            <span className="font-bold text-[#071a3a]">{progress[segment.key]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const QUICK_LINKS = [
  { href: "/grants/eligible", label: "My Matches", icon: Sparkles, primary: true },
  { href: "/founder-pack", label: "Founder Pack", icon: FileText, primary: false },
  { href: "/profile", label: "Business DNA", icon: Dna, primary: false },
  { href: "/grants", label: "Grant Library", icon: Library, primary: false },
];

export function FundingDashboard({
  displayName,
  topOptions,
  matchTiles,
  deadlineTile,
  progress,
}: FundingDashboardProps) {
  const totalApplications = progress.draft + progress.inReview + progress.submitted;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">Funding dashboard</h1>
          <p className="truncate text-sm text-muted-foreground">{displayName}</p>
        </div>
      </header>

      {/* The main value, first: the best options to act on, and where applications stand. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-labelledby="top-options" className="min-w-0 rounded-2xl border bg-card p-3 shadow-sm sm:p-4">
          <div className="flex items-center justify-between gap-3 px-1 pb-1 sm:px-2">
            <h2 id="top-options" className="text-lg font-bold tracking-tight text-[#071a3a]">Your top funding options</h2>
            <Link href="/grants/eligible" className="shrink-0 text-sm font-semibold text-blue-700 hover:underline">
              View all
            </Link>
          </div>
          {topOptions}
        </section>

        <section aria-labelledby="application-progress" className="relative min-w-0 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-blue-300">
          <div className="flex items-center justify-between gap-3">
            <h2 id="application-progress" className="text-lg font-bold tracking-tight text-[#071a3a]">Application progress</h2>
            {/* Covers the whole card (its ::after fills it), so a click anywhere opens Applications. */}
            <Link
              href="/applications"
              className="shrink-0 text-sm font-semibold text-blue-700 after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-600"
            >
              Open
            </Link>
          </div>
          <div className="mt-3">
            <ProgressRing progress={progress} />
          </div>
          {totalApplications === 0 && (
            <p className="mt-3 text-center text-sm text-muted-foreground">Pick an option to start your first application.</p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {matchTiles}
        <StatTile icon={BarChart3} label="Applications" value={String(totalApplications)} href="/applications">
          {progress.inReview} in review, {progress.submitted} submitted
        </StatTile>
        {deadlineTile}
      </div>

      <nav aria-label="Quick links" className="grid grid-cols-2 gap-2 rounded-2xl border bg-card p-2 sm:gap-3 sm:p-3 lg:grid-cols-4">
        {QUICK_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={
              link.primary
                ? "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700"
                : "inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold text-[#071a3a] hover:bg-muted"
            }
          >
            <link.icon className="h-4 w-4" aria-hidden="true" />
            {link.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
