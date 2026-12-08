"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Building2, ArrowRight, Bookmark } from "lucide-react";
import { GrantTag } from "@/components/grants/grant-summary";
import type { GrantFitPreview, GrantFitTag } from "@/lib/grant-fit-preview";
import type { GrantEffortSignal } from "@/lib/grant-effort";
import { formatGrantFundingValue, type GrantFundingValue } from "@/lib/grant-value";

interface GrantCardProps {
  id: string;
  name: string;
  funder: string;
  amount: number | null;
  deadline: string | null;
  /** No closing date because the scheme is open all year. */
  openAllYear?: boolean;
  /** No closing date found yet: the card asks the reader to check it with the funder. */
  dateUnconfirmed?: boolean;
  /** The library's query string (tab, filters, page), so the grant page's "Back" returns to it. */
  libraryView?: string;
  /** Closed before its stored deadline (or its page removed): show "Closed", not the date. */
  closedEarly?: boolean;
  sectors: string[];
  regions: string[];
  applicantTypes?: string[];
  matchScore?: number;
  matchReason?: string;
  urgencyLevel?: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  urgencyLabel?: string;
  /** When the grant was added to the database (ISO string). */
  addedAt?: string | null;
  isSaved?: boolean;
  userState?: GrantUserState | null;
  onToggleSave?: () => void;
  urlStatus?: string | null;
  urlCheckedAt?: string | null;
  verificationWarning?: string | null;
  source?: string | null;
  scoringSource?: string | null;
  showUnscoredState?: boolean;
  targetSummary?: string | null;
  opportunityType?: string | null;
  tagExplanations?: GrantFitTag[];
  whyNotSuggested?: string[];
  matchSection?: GrantFitPreview["matchSection"];
  fundingValue?: GrantFundingValue | null;
  effort?: GrantEffortSignal | null;
  recommendationCategory?: string | null;
  primaryBlocker?: string | null;
  nextAction?: string | null;
}

type GrantUserState = "saved" | "viewed" | "deferred" | "applied" | "dismissed";

function stateLabel(status?: GrantUserState | null, isSaved?: boolean): string | null {
  if (status === "saved" || (!status && isSaved)) return "Saved";
  if (status === "deferred") return "Deferred";
  if (status === "applied") return "In Applications";
  if (status === "dismissed") return "Dismissed";
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "30 Jun 2027". Built by hand rather than with toLocaleDateString, whose output differs between
 * the server and the browser ("30 Jun 27" vs "30 Jun ’27") and breaks hydration.
 */
function cardDate(value: string): string | null {
  // Read the calendar date as stored ("2027-06-30T00:00:00"): converting through a Date would
  // shift it by the time zone and show the day before.
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  return `${Number(day)} ${MONTHS[Number(month) - 1] ?? ""} ${year}`.replace("  ", " ");
}

export function GrantCard({
  id,
  name,
  funder,
  amount,
  deadline,
  openAllYear,
  dateUnconfirmed,
  libraryView,
  closedEarly,
  urlStatus,
  sectors,
  regions,
  applicantTypes,
  matchScore,
  urgencyLevel,
  urgencyLabel,
  isSaved,
  userState,
  onToggleSave,
  targetSummary,
  opportunityType,
  fundingValue,
  effort,
}: GrantCardProps) {
  const state = stateLabel(userState, isSaved);
  const funding = (fundingValue ? formatGrantFundingValue(fundingValue) : formatGrantFundingValue(amount))
    .replace(/ · verify terms$/, "")
    .replace(/^Listed /, "")
    .replace(/GBP\s?/, "£");
  const deadlineText = closedEarly
    ? "Closed"
    : deadline
    ? cardDate(deadline)
    : openAllYear
      ? "Open all year"
      : dateUnconfirmed
        ? "Set by funder"
        : null;
  const urgent = urgencyLevel === "HIGH" || urgencyLevel === "MEDIUM";
  // Carry the library view (tab, filters, page) so "Back" returns to it.
  const href = `/grants/${id}?from=grants${libraryView ? `&back=${encodeURIComponent(libraryView)}` : ""}`;

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold leading-snug text-[#071a3a] [overflow-wrap:anywhere]">
            <Link href={href} className="hover:underline">
              {name}
            </Link>
          </h3>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{funder}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {matchScore !== undefined && (
            <span
              className={`rounded-xl px-2.5 py-1.5 text-center leading-none ${
                matchScore >= 70 ? "bg-emerald-50 text-emerald-800" : matchScore >= 50 ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-700"
              }`}
            >
              <span className="block text-base font-bold">{matchScore}%</span>
              <span className="block text-[10px] font-semibold">fit</span>
            </span>
          )}
          {onToggleSave && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={(e) => {
                e.preventDefault();
                onToggleSave();
              }}
              aria-label={isSaved ? "Remove from saved" : "Save this grant"}
              aria-pressed={Boolean(isSaved)}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? "fill-primary text-primary" : ""}`} />
            </Button>
          )}
        </div>
      </div>

      {/* A fact we do not hold is left out: an empty box reads as a broken listing. */}
      <dl className="mt-3 grid auto-cols-fr grid-flow-col gap-2 text-sm">
        {[
          { label: "Funding", value: funding || null },
          { label: "Time to apply", value: effort?.estimatedTimeLabel ? effort.estimatedTimeLabel : null, note: effort?.timeNote ?? null },
          { label: "Deadline", value: deadlineText, note: urgent ? urgencyLabel : closedEarly ? (urlStatus === "dead" ? "Funder page removed" : "Closed by the funder") : dateUnconfirmed && !deadline ? "See their website" : null },
        ].filter((fact) => fact.value).map((fact) => (
          <div key={fact.label} className={`min-w-0 rounded-lg px-2.5 py-2 ${fact.label === "Deadline" && urgent ? "bg-amber-50" : "bg-[#f4f8ff]"}`}>
            <dt className="text-[11px] font-medium text-muted-foreground">{fact.label}</dt>
            <dd className="truncate font-bold text-[#071a3a]" title={fact.value ?? undefined}>
              {fact.value ?? ""}
            </dd>
            {fact.note && <dd className={`truncate text-[11px] font-semibold ${urgent ? "text-amber-800" : "text-blue-700"}`}>{fact.note}</dd>}
          </div>
        ))}
      </dl>

      {targetSummary && <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{targetSummary}</p>}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {state && <GrantTag kind="type">{state}</GrantTag>}
        {opportunityType && <GrantTag kind="type">{opportunityType}</GrantTag>}
        {regions.slice(0, 1).map((region) => (
          <GrantTag key={`region-${region}`} kind="place">{region}</GrantTag>
        ))}
        {sectors.slice(0, 2).map((sector) => (
          <GrantTag key={`sector-${sector}`} kind="sector">{sector}</GrantTag>
        ))}
        {(applicantTypes ?? []).slice(0, 1).map((type) => (
          <GrantTag key={`applicant-${type}`} kind="applicant">{type}</GrantTag>
        ))}
      </div>

      <Link
        href={href}
        className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:mt-auto sm:self-start"
      >
        View details <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  );
}
