"use client";

import type { ApplicationPriority } from "@/lib/application-priority";
import { ApplicationPriorityPanel } from "@/components/grants/application-priority-panel";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import { grantBlockerAction } from "@/lib/grant-blocker-actions";
import { preliminaryScoreStatus } from "@/lib/preliminary-score-status";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import type { CriteriaAssessment, CriteriaDocument } from "@/lib/criteria";

import { CriteriaBadges } from "./criteria-panel";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  FileText,
  LinkIcon,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import type { GrantEffortSignal } from "@/lib/grant-effort";
import type { FitChecks } from "@/lib/fit-checks";
import {
  formatGrantFundingValue,
  type GrantFundingValue,
} from "@/lib/grant-value";
import type {
  ConfidenceState,
  ScoreDimensions,
} from "@/lib/grant-decision-signals";
import { isGrantAggregatorClassificationReason } from "@/lib/grant-application-url-quality";

type GrantUserState = "saved" | "viewed" | "deferred" | "applied" | "dismissed";

export interface EligibleGrant {
  fitChecks?: FitChecks;
  recordIssue?: string | null;
  /** No closing date because the scheme is open all year. */
  openAllYear?: boolean;
  funderSiteHost?: string | null;
  applicationPriority?: ApplicationPriority;
  criteriaAssessment?: CriteriaAssessment;
  opportunityType?: string | null;
  currency?: string | null;
  fundingTerms?: CriteriaDocument["terms"];
  grantId: string;
  grantName: string;
  funder: string;
  amount?: number | null;
  fundingValue?: GrantFundingValue | null;
  fundingValueType?: string | null;
  fundingValueEvidence?: string | null;
  deadline: string | null;
  addedAt?: string | null;
  scoredAt?: string | null;
  score: number;
  decision: string | null;
  summary: string | null;
  missingCriteria: string[] | null;
  improvementPlan: { gaps?: string[]; actions?: string[] } | null;
  outcomeWarnings?: string[];
  verificationWarning?: string | null;
  applicationUrl?: string | null;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
  applicationUrlQuality?: string | null;
  applicationUrlKind?: string | null;
  applicationUrlQualityReason?: string | null;
  scoringSource?: string | null;
  userState?: GrantUserState | null;
  effort?: GrantEffortSignal | null;
  scoreDimensions?: ScoreDimensions | null;
  confidenceState?: ConfidenceState | null;
  recommendationCategory?: string | null;
  primaryBlocker?: string | null;
  primaryBlockerAction?: { label: string; href: string } | null;
  assessmentRefreshPending?: boolean;
  nextAction?: string | null;
  profileFactsNeeded?: string[] | null;
}

const pageLoadedAt = Date.now();

function scoreBadgeVariant(score: number): "default" | "secondary" | "outline" {
  if (score >= 85) return "default";
  if (score >= 50) return "secondary";
  return "outline";
}

function formatAddedAt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function stateLabel(status?: GrantUserState | null): string | null {
  if (status === "saved") return "Saved";
  if (status === "viewed") return "Viewed";
  if (status === "deferred") return "Deferred";
  if (status === "applied") return "In Applications";
  if (status === "dismissed") return "Dismissed";
  return null;
}

export function hasVerifiedApplicationStart(quality?: string | null): boolean {
  return quality === "verified_direct" || quality === "verified_portal";
}

function applicationLinkLabel(
  quality?: string | null,
  reason?: string | null,
): string {
  if (isGrantAggregatorClassificationReason(reason))
    return "Funding directory link";
  if (hasVerifiedApplicationStart(quality)) return "Direct grant form link";
  if (quality === "rejected") return "Needs official funder link";
  return "Grant page link";
}

function stateToast(status: GrantUserState): string {
  if (status === "saved")
    return "Saved. This grant stays available in your active matches.";
  if (status === "viewed")
    return "Marked as reviewed. It will move out of active Suggested.";
  if (status === "deferred")
    return "Deferred for later. It will no longer clog active Suggested or proactive reminders.";
  if (status === "applied")
    return "Added to Applications. It will no longer appear in active Suggested.";
  return "Dismissed. It will no longer appear in active matches.";
}

export function EligibleGrantCard({
  grant,
  onStateChanged,
}: {
  grant: EligibleGrant;
  onStateChanged?: (grant: EligibleGrant, status: GrantUserState) => void;
}) {
  const detailHref = `/grants/${grant.grantId}?from=matches`;
  const deadline = grantDeadlineDisplay(grant.deadline, pageLoadedAt, { openAllYear: grant.openAllYear });
  const addedAt = formatAddedAt(grant.addedAt);
  const [currentState, setCurrentState] = useState<GrantUserState | null>(
    grant.userState ?? null,
  );
  const [loadingState, setLoadingState] = useState<GrantUserState | null>(null);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState<string | null>(
    null,
  );
  const [feedbackSent, setFeedbackSent] = useState<string | null>(null);
  const state = stateLabel(currentState);
  const sourceLinks = resolveGrantSourceLinks(grant);
  const verifiedApplicationStart = !!sourceLinks.applicationUrl;
  const isAggregatorDirectoryLink = sourceLinks.discoveryOnly;
  const linkLabel = verifiedApplicationStart ? applicationLinkLabel(grant.applicationUrlQuality, grant.applicationUrlQualityReason)
    : sourceLinks.isOfficial ? "Review official grant page" : "Review grant information";
  // Users are only ever sent to the funder's own site.
  const externalActionHref = sourceLinks.directUrl;

  const actions: string[] = [];
  if (grant.improvementPlan?.actions?.length)
    actions.push(...grant.improvementPlan.actions);
  if (grant.improvementPlan?.gaps?.length)
    actions.push(...grant.improvementPlan.gaps);
  if (grant.missingCriteria?.length) actions.push(...grant.missingCriteria);
  const uniqueActions = [...new Set(actions)].slice(0, 3);

  useEffect(() => {
    setCurrentState(grant.userState ?? null);
  }, [grant.userState]);

  async function markGrantState(status: GrantUserState) {
    if (loadingState || status === currentState) return;
    setLoadingState(status);
    try {
      const response = await fetch("/api/grants/user-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grantId: grant.grantId, status }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : "Could not update grant status",
        );
      }
      setCurrentState(status);
      toast.success(stateToast(status));
      onStateChanged?.({ ...grant, userState: status }, status);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update grant status",
      );
    } finally {
      setLoadingState(null);
    }
  }

  async function submitFeedback(category: string) {
    if (feedbackSubmitting) return;
    setFeedbackSubmitting(category);
    try {
      const response = await fetch("/api/grants/recommendation-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grantId: grant.grantId,
          category,
          source: "eligible_match_card",
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : "Could not save feedback",
        );
      }
      setFeedbackSent(category);
      if (body.grantState === "applied") {
        setCurrentState("applied");
        onStateChanged?.({ ...grant, userState: "applied" }, "applied");
        toast.success("Marked as already applied. Removed from active matches.");
      } else {
        toast.success("Feedback saved for review.");
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save feedback",
      );
    } finally {
      setFeedbackSubmitting(null);
    }
  }

  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      {grant.criteriaAssessment && (
        <CriteriaBadges
          assessment={grant.criteriaAssessment}
          grantId={grant.grantId}
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <Link
            href={detailHref}
            className="break-words text-lg font-semibold leading-snug text-foreground hover:underline"
          >
            {grant.grantName}
          </Link>
          <p className="mt-0.5 break-words text-sm text-muted-foreground">
            {grant.funder}
            {addedAt && (
              <>
                {" · "}
                <span>Added {addedAt}</span>
              </>
            )}
          </p>
        </div>
        <Badge variant={scoreBadgeVariant(grant.score)} className="shrink-0">
          {grant.score}%{" "}
          {grant.scoringSource === "heuristic" ? "prelim" : "fit indicator"}
        </Badge>
      </div>

      {grant.criteriaAssessment && (
        <div className="my-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {grant.criteriaAssessment.criteria
              .filter((c) => c.status === "met")
              .slice(0, 3)
              .map((c) => (
                <span
                  className="rounded bg-green-50 p-1 text-sm text-green-800"
                  key={c.id}
                >
                  ✓ {c.label}
                </span>
              ))}
          </div>
          <div className="flex flex-wrap gap-3 text-sm text-blue-700">
            <Link href={`${detailHref}#verify`}>Verify eligibility</Link>
            <Link href={`${detailHref}#readiness`}>Improve readiness</Link>
            <Link href={`/founder-pack?grantId=${grant.grantId}`}>
              Start preparation
            </Link>
            <button
              disabled={!!loadingState}
              onClick={() => void markGrantState("saved")}
            >
              Save
            </button>
          </div>
        </div>
      )}
      {grant.scoringSource === "heuristic" && (
        <Badge
          variant="outline"
          className="w-fit border-amber-200 bg-amber-50 text-amber-700"
        >
          {preliminaryScoreStatus({ name: grant.grantName, deadline: grant.deadline }, grant.score)}
        </Badge>
      )}

      {state && (
        <Badge
          variant="outline"
          className="w-fit border-blue-200 bg-blue-50 text-blue-700"
        >
          {state}
        </Badge>
      )}

      <Badge
        variant="outline"
        className={`w-fit gap-1.5 ${
          verifiedApplicationStart
            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
            : isAggregatorDirectoryLink ||
                (grant.applicationUrlQuality === "rejected" && !sourceLinks.isOfficial)
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-slate-200 bg-slate-50 text-slate-700"
        }`}
      >
        {verifiedApplicationStart ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          <LinkIcon className="h-3.5 w-3.5" />
        )}
        {linkLabel}
      </Badge>

      {/* A value we do not hold is left out, not labelled "not confirmed". */}
      <div className="flex flex-wrap gap-3 [&>*]:min-w-[9rem] [&>*]:flex-1">
        {(grant.fundingValue?.amount ?? grant.amount) != null && (
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{grant.fundingValue?.type === "unknown" && grant.fundingValue.amount != null ? "Listed funding" : "Award"}</p>
            <p className="mt-1 font-semibold">
              {formatGrantFundingValue(grant.fundingValue ?? grant.amount)}
            </p>
            {(grant.fundingValue?.currency ?? grant.currency) && (
              <p className="mt-1 text-xs text-slate-500">Currency: {grant.fundingValue?.currency ?? grant.currency}</p>
            )}
          </div>
        )}
        {grant.effort?.effortBand && (
          <div className="rounded-xl bg-blue-50 p-3">
            <p className="text-xs font-medium text-blue-700">Effort</p>
            <p className="mt-1 font-semibold">{grant.effort.effortBand}</p>
          </div>
        )}
        {(grant.deadline || grant.openAllYear) && (
          <div
            className={`rounded-xl p-3 ${deadline.urgent ? "bg-amber-50 text-amber-950" : "bg-slate-50"}`}
          >
            <p className="text-xs font-medium">Listed deadline</p>
            <p className="mt-1 font-semibold">{deadline.date}</p>
            <p className="mt-1 text-xs">{deadline.urgency}</p>
          </div>
        )}
      </div>
      {grant.applicationPriority && <ApplicationPriorityPanel priority={grant.applicationPriority} />}
      {grant.assessmentRefreshPending && (
        <p role="status" className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Profile updated. Completed missing-field blockers have been cleared; the previous score remains until eligibility is reassessed.
        </p>
      )}
      {grant.primaryBlocker && (
        <p className="rounded-lg border-l-4 border-amber-400 bg-amber-50 p-3 text-sm">
          {grant.primaryBlocker}
        </p>
      )}
      <details className="rounded-xl border border-slate-100 p-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">
          Match explanation & requirements
        </summary>
        <div className="mt-3 space-y-3">
          {grant.opportunityType && grant.opportunityType !== "unknown" && (
            <p className="text-sm">
              Funding type: {grant.opportunityType.replaceAll("_", " ")}
            </p>
          )}
          {grant.fundingTerms?.map((t) => (
            <p className="text-sm" key={t.label}>
              {t.label}: {t.value}
            </p>
          ))}
          {(grant.recommendationCategory ??
            grant.effort?.recommendationCategory) && (
            <Badge
              variant="outline"
              className="w-fit border-emerald-200 bg-emerald-50 text-emerald-700"
            >
              {grant.recommendationCategory ??
                grant.effort?.recommendationCategory}
            </Badge>
          )}

          {(grant.primaryBlocker || grant.nextAction) && (
            <div className="rounded-md border border-blue-100 bg-blue-50/50 px-3 py-2 text-xs text-blue-950">
              {grant.primaryBlocker && (
                <p>
                  <span className="font-semibold">Primary blocker: </span>
                  <span className="text-blue-900/80">
                    {grant.primaryBlocker}
                  </span>
                  <Button asChild size="sm" variant="outline" className="mt-2 flex w-fit gap-1">
                    <Link href={(grant.primaryBlockerAction ?? grantBlockerAction(grant.primaryBlocker, grant.grantId)).href}>{(grant.primaryBlockerAction ?? grantBlockerAction(grant.primaryBlocker, grant.grantId)).label}<ArrowRight className="h-3 w-3" /></Link>
                  </Button>
                </p>
              )}
              {grant.nextAction && (
                <p className={grant.primaryBlocker ? "mt-1" : ""}>
                  <span className="font-semibold">Next action: </span>
                  <span className="text-blue-900/80">{grant.nextAction}</span>
                  <Button asChild size="sm" variant="outline" className="mt-2 flex w-fit gap-1">
                    <Link href={grantBlockerAction(grant.nextAction, grant.grantId).href}>{grantBlockerAction(grant.nextAction, grant.grantId).label}<ArrowRight className="h-3 w-3" /></Link>
                  </Button>
                </p>
              )}
            </div>
          )}

          {grant.summary && (
            <p className="text-sm text-muted-foreground line-clamp-2">
              {grant.summary}
            </p>
          )}

          {uniqueActions.length > 0 && grant.score < 70 && (
            <div className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="space-y-2"><span className="font-medium">To improve:</span>{uniqueActions.map((action) => <div key={action} className="space-y-1"><p>{action}</p><Button asChild variant="outline" size="sm"><Link href={grantBlockerAction(action, grant.grantId).href}>{grantBlockerAction(action, grant.grantId).label}</Link></Button></div>)}</div>
            </div>
          )}

          {grant.effort?.whatToCheck?.length ? (
            <div className="rounded-md border border-blue-100 bg-white px-3 py-2 text-xs text-blue-950">
              <span className="font-semibold">Check before applying: </span>
              <span className="text-blue-900/80">
                {grant.effort.whatToCheck.join(" ")}
              </span>
              <Button asChild variant="outline" size="sm" className="mt-2 w-fit"><Link href={grantBlockerAction(grant.effort.whatToCheck.join(" "), grant.grantId).href}>Review requirements <ArrowRight className="h-3 w-3" /></Link></Button>
            </div>
          ) : null}

          {grant.verificationWarning && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{grant.verificationWarning}</span>
            </div>
          )}

          {!verifiedApplicationStart && (
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                isAggregatorDirectoryLink ||
                (grant.applicationUrlQuality === "rejected" && !sourceLinks.isOfficial)
                  ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
                  : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-300"
              }`}
            >
              <LinkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {isAggregatorDirectoryLink
                  ? "This link opens another grant directory or funding finder, not the official funder page. Save the funder page or direct application form before applying."
                  : (grant.applicationUrlQuality === "rejected" && !sourceLinks.isOfficial)
                    ? "This link is not specific enough to use as an application route. Save the official funder page or direct form first."
                    : "This is a grant information page, not a verified direct form yet. Review the page to find the funder application route."}
              </span>
            </div>
          )}
        </div>
      </details>

      <div className="mt-2 flex flex-wrap items-center gap-2 pt-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Status
          </span>
          <Select
            value={currentState ?? "active"}
            onValueChange={(value) => {
              if (value === "active") return;
              void markGrantState(value as GrantUserState);
            }}
            disabled={loadingState != null}
          >
            <SelectTrigger className="h-8 w-[172px] text-xs">
              <SelectValue placeholder="Set status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active" disabled>
                Set status
              </SelectItem>
              <SelectItem value="saved">Save / keep active</SelectItem>
              <SelectItem value="viewed">Reviewed / seen before</SelectItem>
              <SelectItem value="deferred">Defer for later</SelectItem>
              <SelectItem value="applied">Add to Applications</SelectItem>
              <SelectItem value="dismissed">Dismiss</SelectItem>
            </SelectContent>
          </Select>
          {loadingState && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          )}
        </div>
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link href={detailHref}>
            <FileText className="h-3.5 w-3.5" />
            View details
          </Link>
        </Button>
        {externalActionHref && (
          <Button asChild size="sm" className="gap-1.5">
            <a
              href={externalActionHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              {verifiedApplicationStart ? "Apply" : "Review grant page"}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}
      </div>

      <details className="border-t pt-3">
        <summary className="cursor-pointer text-xs text-muted-foreground">
          Give feedback
        </summary>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs font-medium text-muted-foreground">
            Feedback
          </span>
          {[
            ["relevant", "Relevant"],
            ["not_relevant", "Not relevant"],
            ["expired", "Expired"],
            ["wrong_location", "Wrong location"],
            ["not_my_business_type", "Wrong type"],
            ["already_applied", "Already applied"],
          ].map(([category, label]) => (
            <Button
              key={category}
              type="button"
              variant={feedbackSent === category ? "secondary" : "outline"}
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={feedbackSubmitting != null}
              onClick={() => submitFeedback(category)}
            >
              {feedbackSubmitting === category && (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              )}
              {label}
            </Button>
          ))}
        </div>
      </details>
    </div>
  );
}
