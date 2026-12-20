import Link from "next/link";
import {
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  CircleHelp,
  Clock,
  ExternalLink,
  Layers,
  MapPin,
  PoundSterling,
  Search,
  Sparkles,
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

export const MATCH_ORDERS = ["recommended", "fit", "quickest", "award"] as const;
export type MatchOrder = (typeof MATCH_ORDERS)[number];

const ORDER_LABEL: Record<MatchOrder, string> = {
  recommended: "Recommended",
  fit: "Best fit",
  quickest: "Quickest",
  award: "Largest award",
};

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
  order: MatchOrder;
  /** Link that switches the order of the top options, keyed by order. */
  orderHrefs: Record<MatchOrder, string>;
  needs: {
    fundingTarget: string | null;
    purposes: string[];
    location: string | null;
  };
};

export const PICK_COPY: Record<TopPickKind, { label: string; help: string }> = {
  quickest: {
    label: "Quickest application",
    help: "Least application work: forms, documents and time.",
  },
  local: {
    label: "Best local match",
    help: "Closest location fit: area served and local eligibility.",
  },
  fit: {
    label: "Best name match",
    help: "Closest purpose fit: your business and the grant's aims.",
  },
  also: {
    label: "Next best fit",
    help: "The next-highest fit score after your other picks.",
  },
};

export const STATUS_STYLE: Record<FitStatus, { chip: string; soft: string; icon: string; word: string }> = {
  met: {
    chip: "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100",
    soft: "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100",
    icon: "text-emerald-600 dark:text-emerald-400",
    word: "Met",
  },
  check: {
    chip: "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100",
    soft: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100",
    icon: "text-amber-600 dark:text-amber-400",
    word: "Needs checking",
  },
  fail: {
    chip: "border-red-400 bg-red-100 text-red-950 dark:border-red-700 dark:bg-red-950/50 dark:text-red-100",
    soft: "border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/30 dark:text-red-100",
    icon: "text-red-600 dark:text-red-400",
    word: "Fails",
  },
};

export function StatusIcon({ status, className = "" }: { status: FitStatus; className?: string }) {
  const Icon = status === "met" ? CheckCircle2 : status === "fail" ? XCircle : CircleHelp;
  return <Icon className={`h-4 w-4 shrink-0 ${STATUS_STYLE[status].icon} ${className}`} aria-hidden="true" />;
}

function FitRow({ label, check }: { label: string; check: FitCheck }) {
  const style = STATUS_STYLE[check.status];
  return (
    <li className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${style.chip}`}>
      <StatusIcon status={check.status} className="mt-0.5" />
      <span className="min-w-0">
        <span className="font-semibold">{label}</span>
        <span className="sr-only"> ({style.word})</span>
        <span className="block text-xs leading-snug opacity-90">{check.reason}</span>
      </span>
    </li>
  );
}

/** A fact we do not hold is left out, not labelled "not confirmed". */
function Fact({ icon: Icon, label, value, note }: { icon: typeof Clock; label: string; value: string | null; note?: string }) {
  if (!value) return null;
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-base font-bold leading-tight [overflow-wrap:anywhere]">{value}</div>
        {note && <div className="text-xs leading-snug text-muted-foreground">{note}</div>}
      </div>
    </div>
  );
}

export function fundingLabel(grant: EligibleGrant): string | null {
  const value = grant.fundingValue
    ? { ...grant.fundingValue, currency: grant.fundingValue.currency ?? grant.currency ?? null }
    : (grant.amount ?? null);
  const text = formatGrantFundingValue(value);
  return !text
    ? null
    : text.replace(/ · verify terms$/, "").replace(/^Listed /, "").replace(/GBP\s?/, "£");
}

export function timeLabel(grant: EligibleGrant): string | null {
  return grant.effort?.estimatedTimeLabel ? grant.effort.estimatedTimeLabel : null;
}

/** One line that sums up the three checks, shown above the buttons. */
export function verdict(grant: EligibleGrant): { status: FitStatus; text: string } {
  const checks = grant.fitChecks;
  if (!checks) return { status: "check", text: "Fit needs checks" };
  if (checks.funding.status === "fail") return { status: "fail", text: "Funding gap" };
  if (checks.terms.status === "fail") return { status: "fail", text: "Terms don't fit" };
  if (checks.company.status === "fail") return { status: "fail", text: "Company doesn't qualify" };
  if (checks.metCount === 3) return { status: "met", text: "All three checks met" };
  return { status: "check", text: "Fit needs checks" };
}

function PickCard({ pick }: { pick: MatchOverviewPick }) {
  const { kind, grant } = pick;
  const copy = PICK_COPY[kind];
  const checks = grant.fitChecks;
  const deadline = grantDeadlineDisplay(grant.deadline, undefined, { openAllYear: grant.openAllYear });
  const links = resolveGrantSourceLinks(grant);
  const formHref = links.directUrl;
  const detailHref = `/grants/${grant.grantId}?from=matches`;
  const summary = verdict(grant);
  const metItems = checks?.keyItems.filter((item) => item.status === "met").length ?? 0;

  return (
    <article className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,13.5rem)] lg:gap-4">
        {/* Left: which pick this is, and what it is */}
        <div className="min-w-0">
          <span className="inline-flex items-center rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">
            {copy.label}
          </span>
          <p className="mt-1.5 text-xs leading-snug text-muted-foreground">{copy.help}</p>
          <h3 className="mt-3 text-lg font-bold leading-snug">
            <Link href={detailHref} className="hover:underline">{grant.grantName}</Link>
          </h3>
          <p className="text-sm text-muted-foreground">{grant.funder}</p>
          {(checks?.localArea || checks?.repayable) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {checks?.localArea && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {checks.localArea}
                </span>
              )}
              {checks?.repayable && (
                <span className="rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 font-medium text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100">
                  Loan or repayable finance
                </span>
              )}
            </div>
          )}
          {checks?.matchedPurpose && (
            <div className="mt-3 flex items-start gap-2 border-t pt-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Fits your purpose</div>
                <div className="text-sm font-semibold leading-snug">{checks.matchedPurpose}</div>
              </div>
            </div>
          )}
        </div>

        {/* Middle: the facts and the checks */}
        <div className="min-w-0 lg:border-l lg:pl-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <Fact icon={PoundSterling} label="Funding" value={fundingLabel(grant)} />
            <Fact icon={Clock} label="Application time" value={timeLabel(grant)} note={grant.effort?.timeNote ?? "Estimated preparation"} />
            <Fact icon={Timer} label="Deadline" value={grant.deadline || grant.openAllYear ? deadline.date : null} note={deadline.urgency} />
          </div>

          {checks && (
            <>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <h4 className="text-sm font-semibold">Screening groups</h4>
                <span className="text-xs text-muted-foreground">Company fit → Funding fit → Terms fit</span>
              </div>
              <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-3" aria-label="Screening groups">
                <FitRow label="Company" check={checks.company} />
                <FitRow label="Funding" check={checks.funding} />
                <FitRow label="Terms" check={checks.terms} />
              </ul>

              <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <h4 className="text-sm font-semibold">Key fit items</h4>
                <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  {metItems} of {checks.keyItems.length} met
                </span>
              </div>
              <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Key fit items">
                {checks.keyItems.map((item) => (
                  <li
                    key={item.label}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[item.status].soft}`}
                  >
                    <StatusIcon status={item.status} className="h-3.5 w-3.5" />
                    {item.label}
                    <span className="sr-only"> ({STATUS_STYLE[item.status].word})</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {/* Right: the score and what to do next */}
        <div className="flex min-w-0 flex-col gap-2 lg:border-l lg:pl-4">
          <div className="flex items-center gap-3">
            <span className="text-3xl font-bold tracking-tight text-blue-700 dark:text-blue-300">{Math.round(grant.score)}%</span>
            <span className="min-w-0 leading-tight">
              <span className="block text-sm font-semibold text-blue-700 dark:text-blue-300">Name match</span>
              <span className="block text-xs text-muted-foreground">Purpose alignment only</span>
            </span>
          </div>
          <p className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold ${STATUS_STYLE[summary.status].chip}`}>
            <StatusIcon status={summary.status} /> {summary.text}
          </p>
          <Link
            href={detailHref}
            className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Review requirements <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          {formHref ? (
            <a
              href={formHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
            >
              {links.applicationUrl ? "View form" : "View funder page"} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span
              aria-disabled="true"
              className="inline-flex cursor-not-allowed items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold text-muted-foreground"
            >
              View form
            </span>
          )}
          {!links.applicationUrl && (
            <p className="text-center text-xs text-muted-foreground">Form link not yet verified</p>
          )}
        </div>
      </div>
    </article>
  );
}

export function StatTile({ icon: Icon, label, value, children, href }: { icon: typeof Search; label: string; value: string; children?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:flex dark:bg-blue-950/50 dark:text-blue-300">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</div>
        <div className="truncate text-xl font-bold leading-tight tracking-tight sm:text-2xl">{value}</div>
        {children && <div className="mt-0.5 text-xs text-muted-foreground">{children}</div>}
      </div>
    </>
  );
  const tile = "flex min-w-0 gap-3 rounded-2xl border bg-card p-3 sm:p-4";
  return href ? (
    <Link href={href} className={`${tile} transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600`}>
      {body}
    </Link>
  ) : (
    <div className={tile}>{body}</div>
  );
}

export function MatchOverview({
  picks,
  checkedCount,
  matchedCount,
  matchedCountIsMinimum,
  allChecksMetCount,
  queuedCount,
  order,
  orderHrefs,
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
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="match-overview-title" className="text-xl font-bold tracking-tight">
            {picks.length > 0 ? `Top ${picks.length} application ${picks.length === 1 ? "option" : "options"}` : "No strong matches today"}
          </h2>
        </div>
        {picks.length > 1 && (
          <nav aria-label="Order of the top options" className="flex flex-wrap items-center gap-1 text-sm">
            <ArrowUpDown className="mr-1 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {MATCH_ORDERS.map((option) => (
              <Link
                key={option}
                href={orderHrefs[option]}
                scroll={false}
                aria-current={option === order ? "true" : undefined}
                className={
                  option === order
                    ? "rounded-lg border border-blue-600 bg-blue-600 px-3 py-1.5 font-semibold text-white"
                    : "rounded-lg border bg-card px-3 py-1.5 font-medium hover:bg-muted"
                }
              >
                {ORDER_LABEL[option]}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {picks.length > 0 ? (
        <>
          <div className="mt-3 space-y-3">
            {picks.map((pick) => (
              <PickCard key={pick.grant.grantId} pick={pick} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><StatusIcon status="met" /> Met</span>
            <span className="inline-flex items-center gap-1"><StatusIcon status="check" /> Needs checking</span>
            <span className="inline-flex items-center gap-1"><StatusIcon status="fail" /> Fails</span>
            <span>Name match shows purpose alignment. Confirmed fit requires evidence. Times are preparation estimates.</span>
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

      <h2 className="mt-8 text-base font-bold tracking-tight">How we got here</h2>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-[1fr_1.7fr_1fr_1fr]">
        <StatTile icon={Search} label="Grants searched" value={checkedCount.toLocaleString("en-GB")} href="/grants">
          Scored against your business
        </StatTile>
        <StatTile icon={Layers} label="Grants matched" value={`${matchedCount}${matchedCountIsMinimum ? "+" : ""}`} href="/grants/eligible?list=all#all-matches">
          <span className="inline-flex rounded-md border border-blue-300 bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200">
            {allChecksMetCount} {allChecksMetCount === 1 ? "meets" : "meet"} all fit checks
          </span>
          <span className="mt-1.5 hidden flex-wrap items-center gap-1 sm:flex">
            <span className="mr-0.5">Full match needs all three:</span>
            {["Company qualifies", "Funding needs met", "Terms acceptable"].map((text) => (
              <span key={text} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${STATUS_STYLE.met.soft}`}>
                <StatusIcon status="met" className="h-3 w-3" /> {text}
              </span>
            ))}
          </span>
        </StatTile>
        <StatTile icon={Target} label="Best purpose fit" value={bestFit ? `${Math.round(bestFit.score)}%` : "None yet"} href={bestFit ? `/grants/${bestFit.grantId}?from=matches` : "/profile"}>
          <span className="line-clamp-2">{bestFit ? bestFit.grantName : "No grant fits well enough today"}</span>
        </StatTile>
        <StatTile icon={Timer} label="Quickest application" value={quickest?.effort?.estimatedTimeLabel ? quickest.effort.estimatedTimeLabel : "None yet"} href={quickest ? `/grants/${quickest.grantId}?from=matches` : "/profile"}>
          <span className="line-clamp-2">{quickest ? quickest.grantName : "Shown when you have a match"}</span>
        </StatTile>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border bg-card px-4 py-2.5 text-sm sm:mt-3">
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
    </section>
  );
}
