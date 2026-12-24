import { fetchCompanyRecord } from "@/lib/company-record";
import { parseFitReading } from "@/lib/fit-terms-reader";
import { restoreReadinessMetadata } from "@/lib/profile-readiness-compat";
import { loadGrantApplicationPriority } from "@/lib/application-priority-store";
import { ApplicationPriorityPanel } from "@/components/grants/application-priority-panel";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import { GrantSourceReview } from "@/components/grants/grant-source-review";
import { loadReviewedGrantDocuments, guardPublishedAssessment } from "@/lib/reviewed-grant-context";
import { reconcileEligibilityDisplay } from "@/lib/resolved-profile-blockers";
import { profileHashForEligibility } from "@/lib/eligibility-ai-cache";
import { profileForEligibilityGuards } from "@/lib/eligibility-final-score";
import { getProfileMatches } from "@/lib/profile-matches";
import { CriteriaBadges } from "@/components/grants/criteria-panel";
import { isResearchResource } from "@/lib/grant-actionability";
import { criteriaEnabled } from "@/lib/criteria-flags";
import { CriteriaPanel } from "@/components/grants/criteria-panel";
import { PreparationChecklist } from "@/components/grants/preparation-checklist";
import { CustomDocuments } from "@/components/grants/custom-documents";
import { GrantClientsPanel } from "@/components/clients/grant-clients-panel";
import { clientsForGrant } from "@/lib/grant-clients";
import { hasClientsView, homeMembership } from "@/lib/account-type";
import { fundersDocumentList } from "@/lib/application-documents";
import { notFound } from "next/navigation";
import { GrantSection, GrantSummary, GrantTag, GrantTagKey } from "@/components/grants/grant-summary";
import { deriveFitChecks, type FitCheckProfile } from "@/lib/fit-checks";
import { deriveFitAreas, type EarlierFitAnswer, type FitAreasResult } from "@/lib/fit-areas";
import { FitAreaGrid } from "@/components/grants/fit-area-grid";
import { isOpenAllYear } from "@/lib/open-all-year-schemes";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import Link from "next/link";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { ExternalLink, ArrowLeft, AlertTriangle } from "lucide-react";
import { ApplyButton } from "@/components/grants/apply-button";
import { EditApplicationUrl } from "@/components/grants/edit-application-url";
import { EligibilityCard } from "@/components/grants/eligibility-card";
import { GrantAdvisers } from "@/components/grants/grant-advisers";
import { EnsureFormLinkScout } from "@/components/grants/ensure-form-link-scout";
import { checkRequirementsAgainstDocuments } from "@/lib/grant-requirements";
import type { RequiredAttachment } from "@/lib/grant-requirements";
import { planAllows, planAllowsForOrg } from "@/lib/plan-features";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { getConfidenceBand } from "@/lib/claude";
import { GrantStateActions } from "@/components/grants/grant-state-actions";
import { applyEligibilityScoreGuards } from "@/lib/eligibility-score-guards";
import {
  applyOutcomeScoreAdjustment,
  deriveOutcomeLearningAdvisory,
} from "@/lib/outcome-learning";
import { getGrantFitPreviews } from "@/lib/grant-fit-preview";
import type { GrantUserState } from "@/lib/eligible-match-rules";
import { formatGrantFundingValue } from "@/lib/grant-value";
import {
  getGrantFreshnessStatus,
  getGrantVerificationWarning,
  type GrantFreshnessStatus,
} from "@/lib/grant-freshness";

const BACK_LINKS = {
  matches: { href: "/grants/eligible", label: "Back to My Matches" },
  dashboard: { href: "/dashboard", label: "Back to Dashboard" },
  applications: { href: "/applications", label: "Back to Applications" },
  grants: { href: "/grants", label: "Back to Grant Library" },
} as const;

function resolveBackLink(
  searchParams?: Record<string, string | string[] | undefined>,
) {
  const rawFrom = searchParams?.from;
  const from = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;

  if (from === "dashboard") return BACK_LINKS.dashboard;
  if (from === "applications") return BACK_LINKS.applications;
  // Only a Grant Library card says it came from the library (from=grants). Anything else, such as
  // a match email, a refresh or a link opened directly, goes back to the business's matches;
  // the full library is offered beside it.
  if (from === "grants" || searchParams?.back) return { ...BACK_LINKS.grants, href: libraryBackHref(searchParams?.back) };
  return BACK_LINKS.matches;
}

/** Library settings a "Back" link may carry: anything else is dropped, so it only ever leads to the library. */
const LIBRARY_VIEW_KEYS = ["shelf", "page", "pageSize", "sort", "region", "funder", "hideBroken", "hideExpired"] as const;

/** The library view the reader came from (tab, filters, page), or the library's front page. */
function libraryBackHref(raw?: string | string[]): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return BACK_LINKS.grants.href;
  const from = new URLSearchParams(value);
  const kept = new URLSearchParams();
  for (const key of LIBRARY_VIEW_KEYS) {
    const setting = from.get(key);
    if (setting && setting.length <= 200) kept.set(key, setting);
  }
  const query = kept.toString();
  return query ? `/grants?${query}` : BACK_LINKS.grants.href;
}

function closedEligibilityResult(freshness: GrantFreshnessStatus) {
  const message =
    freshness.message ?? "This opportunity appears closed or stale.";
  return {
    decision: "unlikely" as const,
    reason: message,
    confidence: 0,
    score: 0,
    summary: message,
    reasons: [message],
    alignment: [],
    improvementPlan: {
      gaps: ["Opportunity appears closed or temporally stale"],
      actions: [
        "Do not apply through this listing unless the funder confirms the programme is still open.",
      ],
      timeline: "Before applying",
    },
    met: [],
    missing: ["Opportunity appears closed or temporally stale"],
    confidenceBand: "low" as const,
    winProbability: 0,
    evidenceStrength: "weak" as const,
    scoringSource: "manual" as const,
  };
}

export default async function GrantDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const backLink = resolveBackLink(resolvedSearchParams);
  const supabase = getSupabaseAdmin();

  const { data: grant, error: grantError } = await supabase
    .from("Grant")
    .select("*")
    .eq("id", id)
    .single();

  if (grantError || !grant) notFound();

  const { org, orgId, user } = await getActiveOrg();
  // For advisers (or anyone with clients): which clients fit this grant.
  const ownForClients = homeMembership(user.memberships);
  const grantClients = hasClientsView(user.memberships) && ownForClients?.organisationId
    ? await clientsForGrant(
        id,
        String(ownForClients.organisationId),
        (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId)),
      ).catch(() => null)
    : null;
  const canBulkStart = grantClients && grantClients.length > 0
    ? planAllows(await getOrganisationPlanKey(String(ownForClients?.organisationId)).catch(() => "FREE_TRIAL" as const), "bulk_draft_applications")
    : false;
  const freshness = getGrantFreshnessStatus(grant);
  const verificationWarning = getGrantVerificationWarning(grant);
  const grantUrlMeta = grant as {
    detailUrl?: string | null;
    directApplicationUrl?: string | null;
    applicationUrlQuality?: string | null;
    applicationUrlQualityReason?: string | null;
  };
  const sourceLinks = resolveGrantSourceLinks(grant);
  // Only the funder's own page is ever opened. A third-party discovery listing is not linked.
  const detailUrl = sourceLinks.directUrl ?? "";
  const canOpenApplication = !!sourceLinks.applicationUrl;
  const applicationStartUrl = sourceLinks.applicationUrl;
  const profile = org.profiles?.[0];
  const grantAutoImproveEnabled = planAllowsForOrg(org, "grant_auto_improve");
  const hasProfile = !!profile && (profile.completionScore ?? 0) >= 50;
  const profileId = profile?.id ?? null;
  const portfolio =
    criteriaEnabled() && profileId
      ? await getProfileMatches(orgId, profileId)
      : null;
  const canonicalMatch = portfolio
    ? Object.values(portfolio.sections)
        .flat()
        .find((g) => g.grantId === grant.id)
    : null;
  let currentGrantUserState: GrantUserState | null = null;
  if (profileId) {
    try {
      const { data: savedState } = await supabase
        .from("SavedGrant")
        .select("status")
        .eq("organisation_id", orgId)
        .eq("profile_id", profileId)
        .eq("grant_id", grant.id)
        .maybeSingle();
      currentGrantUserState =
        (savedState as { status?: GrantUserState | null } | null)?.status ??
        null;
    } catch (error) {
      console.warn(
        "[grant-detail] could not mark viewed",
        error instanceof Error ? error.message : error,
      );
    }
  }

  const { data: existingApplication } = await supabase
    .from("Application")
    .select("id")
    .eq("organisationId", orgId)
    .eq("grantId", grant.id)
    .eq("profileId", profileId ?? "")
    .maybeSingle();

  let eligibilityScore: number | null = null;
  let initialEligibilityResult: {
    decision: "likely_eligible" | "review" | "unlikely";
    reason: string;
    confidence: number;
    score: number;
    summary?: string;
    reasons?: string[];
    alignment?: string[];
    improvementPlan?: {
      gaps?: string[];
      actions?: string[];
      timeline?: string;
    };
    met?: string[];
    missing?: string[];
    confidenceBand?: "high" | "medium" | "low";
    winProbability?: number;
    evidenceStrength?: "strong" | "medium" | "weak";
    scoringSource?:
      "openai" | "heuristic" | "embedding" | "intelligence" | "manual";
    assessmentRefreshPending?: boolean;
    outcomeWarnings?: string[];
    outcomeStrengths?: string[];
  } | null = null;
  if (profileId) {
    const [{ data: assessment }, { data: outcomeRows }] = await Promise.all([
      supabase
        .from("EligibilityAssessment")
        .select(
          "score, decision, summary, reasons, alignment, improvement_plan, met_criteria, missing_criteria, scoring_source",
        )
        .eq("organisation_id", orgId)
        .eq("profile_id", profileId)
        .eq("grant_id", grant.id)
        .maybeSingle(),
      supabase
        .from("ApplicationOutcome")
        .select(
          "outcome, awardedAmount, funderFeedback, learningNotes, Grant(name, funder)",
        )
        .eq("organisationId", orgId)
        .eq("profileId", profileId)
        .order("reportedAt", { ascending: false })
        .limit(8),
    ]);
    const assessmentRow = assessment as {
      score?: number;
      decision?: "likely_eligible" | "review" | "unlikely";
      scoring_source?:
        "openai" | "heuristic" | "embedding" | "intelligence" | "manual" | null;
      summary?: string | null;
      reasons?: string[] | null;
      alignment?: string[] | null;
      improvement_plan?: {
        gaps?: string[];
        actions?: string[];
        timeline?: string;
      } | null;
      met_criteria?: string[] | null;
      missing_criteria?: string[] | null;
    } | null;
    const source =
      assessmentRow?.scoring_source ??
      (assessmentRow?.summary?.startsWith("Preliminary fit")
        ? "heuristic"
        : "openai");
    eligibilityScore =
      assessmentRow?.score == null
        ? null
        : source === "heuristic"
          ? Math.min(assessmentRow.score, 69)
          : assessmentRow.score;
    if (assessmentRow && eligibilityScore != null) {
      initialEligibilityResult = {
        decision: assessmentRow.decision ?? "review",
        reason: assessmentRow.summary ?? "",
        confidence: eligibilityScore,
        score: eligibilityScore,
        summary: assessmentRow.summary ?? undefined,
        reasons: assessmentRow.reasons ?? [],
        alignment: assessmentRow.alignment ?? [],
        improvementPlan: assessmentRow.improvement_plan ?? undefined,
        met: assessmentRow.met_criteria ?? [],
        missing: assessmentRow.missing_criteria ?? [],
        confidenceBand: getConfidenceBand(eligibilityScore),
        winProbability: eligibilityScore,
        evidenceStrength:
          eligibilityScore >= 80
            ? "strong"
            : eligibilityScore >= 55
              ? "medium"
              : "weak",
        scoringSource: source,
      };
      const guarded = reconcileEligibilityDisplay(profile as Record<string, unknown>, applyOutcomeScoreAdjustment(
        applyEligibilityScoreGuards(
          profileForEligibilityGuards(profile as Record<string, unknown>),
          grant,
          initialEligibilityResult,
        ),
        deriveOutcomeLearningAdvisory(outcomeRows ?? []),
      ));
      eligibilityScore = guarded.score ?? guarded.confidence;
      initialEligibilityResult = {
        ...guarded,
        confidence: eligibilityScore,
        score: eligibilityScore,
        confidenceBand: getConfidenceBand(eligibilityScore),
        winProbability: guarded.winProbability ?? eligibilityScore,
        evidenceStrength:
          guarded.evidenceStrength ??
          (eligibilityScore >= 80
            ? "strong"
            : eligibilityScore >= 55
              ? "medium"
              : "weak"),
        scoringSource: source,
      };
    }
  }

  if (!criteriaEnabled() && initialEligibilityResult && profile) {
    const reviewed = await loadReviewedGrantDocuments(supabase, [grant.id]);
    const doc = reviewed.documents.get(grant.id);
    if (doc) {
      const guarded = guardPublishedAssessment(initialEligibilityResult, doc, profile as Record<string, unknown>);
      eligibilityScore = guarded.score ?? guarded.confidence;
      initialEligibilityResult = { ...initialEligibilityResult, ...guarded, score: eligibilityScore, confidenceBand: getConfidenceBand(eligibilityScore) };
    }
  }
  if (!freshness.usable) {
    eligibilityScore = 0;
    if (hasProfile && profileId) {
      initialEligibilityResult = closedEligibilityResult(freshness);
    }
  }

  const applicationPriority = profileId && profile ? await loadGrantApplicationPriority(supabase,orgId,profileId,profile as Record<string,unknown>,{id:grant.id,name:grant.name,funder:grant.funder},{score:eligibilityScore??0,decision:initialEligibilityResult?.decision,scoringSource:initialEligibilityResult?.scoringSource,refreshPending:initialEligibilityResult?.assessmentRefreshPending,applicationId:existingApplication?.id}) : null;
  let missingDocLabels: string[] = [];
  if (profileId) {
    const rawRequired = (grant as { required_attachments?: unknown })
      .required_attachments;
    const required = (
      Array.isArray(rawRequired) ? rawRequired : []
    ) as RequiredAttachment[];
    if (required.length > 0) {
      const { data: docRows } = await supabase
        .from("Document")
        .select("name, type, category")
        .eq("profileId", profileId)
        .order("createdAt", { ascending: false })
        .limit(20);
      const docRowsAlt = !docRows?.length
        ? await supabase
            .from("Document")
            .select("name, type, category")
            .eq("profile_id", profileId)
            .order("created_at", { ascending: false })
            .limit(20)
        : { data: docRows };
      const documents = (docRowsAlt.data ?? []).map(
        (d: { name: string; type?: string; category?: string }) => ({
          name: d.name,
          type: d.type ?? "",
          category: d.category ?? null,
        }),
      );
      const { missing } = checkRequirementsAgainstDocuments(
        required,
        documents,
      );
      missingDocLabels = missing.map((r) => r.label);
    }
  }

  const fitPreview =
    hasProfile && profileId
      ? ((
          await getGrantFitPreviews({
            supabase,
            organisationId: orgId,
            profile: profile as Record<string, unknown>,
            grants: [grant],
            grantUserStates: currentGrantUserState
              ? { [grant.id]: currentGrantUserState }
              : {},
            appliedGrantIds: existingApplication
              ? new Set([grant.id])
              : new Set<string>(),
          })
        )[grant.id] ?? null)
      : null;

  const grantOpenAllYear = isOpenAllYear(grant);
  const summaryDeadline = grantDeadlineDisplay(grant.deadline ?? null, undefined, { openAllYear: grantOpenAllYear });
  const summaryFunding = fitPreview
    ? formatGrantFundingValue(fitPreview.fundingValue).replace(/ · verify terms$/, "").replace(/^Listed /, "").replace(/GBP\s?/, "£") || null
    : null;
  const summaryChecks =
    profile && initialEligibilityResult
      ? deriveFitChecks({
          profile: profile as FitCheckProfile,
          grant: { ...grant, openAllYear: grantOpenAllYear },
          missing: initialEligibilityResult.missing ?? [],
          score: eligibilityScore ?? 0,
          scoringSource: initialEligibilityResult.scoringSource,
        })
      : null;

  // The twelve fit areas, from the funder's published rules and the checks above.
  let fitAreas: FitAreasResult | null = null;
  // The documents the funder's own page lists, as a start for the business's document list.
  let funderDocuments: string | null = null;
  if (summaryChecks && initialEligibilityResult) {
    const { data: intelligenceRow } = await supabase
      .from("grant_ai_intelligence")
      .select("status, eligibility_criteria, hard_gates, exclusions, fitReading:extracted_criteria->fitReading")
      .eq("grant_id", grant.id)
      .maybeSingle();
    funderDocuments = fundersDocumentList({ fitReading: (intelligenceRow as { fitReading?: unknown } | null)?.fitReading });
    // The company's public record, cached for a day. Only looked up for a registered company.
    const restoredProfile = restoreReadinessMetadata(profile as Record<string, unknown>);
    const companyNumber = String(restoredProfile.registrationNumber ?? "").trim();
    const companyRecord = companyNumber ? await fetchCompanyRecord(companyNumber) : null;
    // The business's own answers to checks the listing could not settle.
    const { data: answerRows } = profileId
      ? await supabase
          .from("grant_criteria_answers")
          .select("criterion_id, answer")
          .eq("organisation_id", orgId)
          .eq("profile_id", profileId)
          .eq("grant_id", grant.id)
          .like("criterion_id", "fit:%")
      : { data: [] };
    const fitAnswers: Record<string, boolean> = {};
    for (const row of answerRows ?? []) {
      const ok = (row.answer as { ok?: unknown } | null)?.ok;
      if (typeof ok === "boolean") fitAnswers[String(row.criterion_id).slice(4)] = ok;
    }
    // The same business's answers on other grants, offered as suggestions on matching checks.
    const earlierAnswers: EarlierFitAnswer[] = [];
    if (profileId) {
      const { data: otherRows } = await supabase
        .from("grant_criteria_answers")
        .select("criterion_id, answer, grant_id")
        .eq("organisation_id", orgId)
        .eq("profile_id", profileId)
        .neq("grant_id", grant.id)
        .like("criterion_id", "fit:%")
        .order("updated_at", { ascending: false })
        .limit(300);
      const otherIds = [...new Set((otherRows ?? []).map((row) => String(row.grant_id)))];
      const { data: otherGrants } = otherIds.length
        ? await supabase.from("Grant").select("id, name").in("id", otherIds)
        : { data: [] };
      const names = new Map((otherGrants ?? []).map((row) => [String(row.id), String(row.name ?? "another grant")]));
      for (const row of otherRows ?? []) {
        const saved = row.answer as { ok?: unknown; text?: unknown } | null;
        if (typeof saved?.ok !== "boolean" || !names.has(String(row.grant_id))) continue;
        earlierAnswers.push({
          key: String(row.criterion_id).slice(4),
          text: typeof saved.text === "string" ? saved.text : null,
          ok: saved.ok,
          grantId: String(row.grant_id),
          grantName: names.get(String(row.grant_id))!,
        });
      }
    }
    const rulesReady = intelligenceRow?.status === "ready";
    const list = (value: unknown) => (rulesReady && Array.isArray(value) ? value.map(String) : []);
    fitAreas = deriveFitAreas({
      checks: summaryChecks,
      rules: [...list(intelligenceRow?.hard_gates), ...list(intelligenceRow?.eligibility_criteria)],
      exclusions: list(intelligenceRow?.exclusions),
      met: initialEligibilityResult.met ?? [],
      missing: initialEligibilityResult.missing ?? [],
      repayable: summaryChecks.repayable,
      answers: fitAnswers,
      earlierAnswers,
      reading: parseFitReading((intelligenceRow as { fitReading?: unknown } | null)?.fitReading),
      // Terms saved before migration 074 live in the readiness metadata; restore them first.
      profile: restoredProfile,
      companyRecord,
      grant: {
        deadline: grant.deadline ?? null,
        text: [grant.eligibility, grant.description, grant.objectives].filter(Boolean).join(" "),
        openAllYear: grantOpenAllYear,
      },
    });
  }

  return (
    <div className="mx-auto max-w-5xl min-w-0 overflow-hidden px-4 py-6 sm:p-6">
      {freshness.usable && !canOpenApplication && (
        <EnsureFormLinkScout
          grantId={grant.id}
          applicationUrl={detailUrl}
          eligibilityScore={eligibilityScore}
        />
      )}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <Link href={backLink.href} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          {backLink.label}
        </Link>
        {backLink.label !== BACK_LINKS.grants.label && (
          <Link href="/grants" className="font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">
            Browse the full Grant Library
          </Link>
        )}
      </div>

      {!freshness.usable &&
        (() => {
          const isDead = freshness.reason === "url_dead";
          const applyByLinkHref = `/apply-by-link?name=${encodeURIComponent(grant.name ?? "")}&funder=${encodeURIComponent(grant.funder ?? "")}&fixGrantId=${grant.id}`;
          return (
            <div
              className={`mb-6 flex gap-3 rounded-lg border p-4 ${
                isDead
                  ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/40"
                  : "border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40"
              }`}
            >
              <AlertTriangle
                className={`h-5 w-5 shrink-0 ${
                  isDead
                    ? "text-red-600 dark:text-red-500"
                    : "text-amber-600 dark:text-amber-500"
                }`}
              />
              <div>
                <p
                  className={`font-medium ${
                    isDead
                      ? "text-red-800 dark:text-red-200"
                      : "text-amber-800 dark:text-amber-200"
                  }`}
                >
                  {isDead
                    ? "This grant link appears to be broken"
                    : "This grant programme appears to be closed or stale"}
                </p>
                <p
                  className={`mt-1 text-sm ${
                    isDead
                      ? "text-red-700 dark:text-red-300"
                      : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {isDead
                    ? "Our automated check found the application link is broken or returns an error. The grant may have been removed or the URL may have changed."
                    : (freshness.message ??
                      "Our automated check detected that this programme may no longer be accepting applications.")}
                </p>
                <Link
                  href={applyByLinkHref}
                  className={`mt-2 inline-block text-sm font-medium underline hover:no-underline ${
                    isDead
                      ? "text-red-800 dark:text-red-200"
                      : "text-amber-800 dark:text-amber-200"
                  }`}
                >
                  Have the correct link? Apply with it here &rarr;
                </Link>
              </div>
            </div>
          );
        })()}

      {criteriaEnabled() && canonicalMatch?.criteriaAssessment && (
        <div className="mb-5 rounded-xl border bg-white p-4">
          <CriteriaBadges
            assessment={canonicalMatch.criteriaAssessment}
            grantId={grant.id}
          />
          <p className="mt-2">
            {canonicalMatch.score}% fit indicator · {canonicalMatch.summary}
          </p>
        </div>
      )}
      {isResearchResource(grant) && (
        <p className="mb-4 rounded border p-4">
          Research resource — this page is a guide or directory, not an
          individual funding award. It is excluded from matches and award
          values.
        </p>
      )}
      {freshness.usable && verificationWarning && (
        <div className="mb-6 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-500" />
          <div>
            <p className="font-medium text-amber-800 dark:text-amber-200">
              {verificationWarning.title}
            </p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
              {verificationWarning.message}
            </p>
          </div>
        </div>
      )}

      {missingDocLabels.length > 0 && (
        <div className="mb-6 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-500" />
          <div>
            <p className="font-medium text-amber-800 dark:text-amber-200">
              This grant may require documents you haven&apos;t uploaded
            </p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
              Add these in Profile → Documents so we can attach them when you
              apply: {missingDocLabels.join(", ")}.
            </p>
            <Link
              href="/profile"
              className="mt-2 inline-block text-sm font-medium text-amber-800 underline hover:no-underline dark:text-amber-200"
            >
              Go to Profile → Documents
            </Link>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <GrantSummary
          name={grant.name}
          funder={grant.funder}
          funding={summaryFunding}
          time={fitPreview?.effort?.estimatedTimeLabel ? fitPreview.effort.estimatedTimeLabel : null}
          timeNote={fitPreview?.effort?.timeNote ?? null}
          deadline={{
            date: summaryDeadline.date || null,
            note: summaryDeadline.urgency || null,
            urgent: summaryDeadline.urgent,
          }}
          score={eligibilityScore}
          checks={summaryChecks}
          hideKeyItems={fitAreas != null}
          actions={
            <>
              {existingApplication ? (
                <Link href={`/applications/${existingApplication.id}`}>
                  <Button className="w-full gap-2 sm:w-auto">View application</Button>
                </Link>
              ) : hasProfile && profileId && freshness.usable && !isResearchResource(grant) ? (
                <ApplyButton
                  key={grant.id}
                  grantId={grant.id}
                  profileId={profileId}
                  applicationUrl={applicationStartUrl}
                  eligibilityScore={eligibilityScore ?? undefined}
                />
              ) : hasProfile && profileId ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  This opportunity looks closed, so preparation is switched off.
                </p>
              ) : (
                <Link href="/profile">
                  <Button className="w-full gap-2 sm:w-auto">Finish your Business DNA to apply</Button>
                </Link>
              )}
              {detailUrl && (
                <a href={detailUrl} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" className="w-full gap-2 sm:w-auto">
                    <ExternalLink className="h-4 w-4" />
                    {canOpenApplication ? "View form" : "View funder page"}
                  </Button>
                </a>
              )}
            </>
          }
        />

        {fitAreas && <FitAreaGrid result={fitAreas} grantId={grant.id} grantName={grant.name} sourceUrl={detailUrl || null} />}
        {profileId && <CustomDocuments grantId={grant.id} funderList={funderDocuments} />}
        {grantClients && <GrantClientsPanel grantId={grant.id} clients={grantClients} ownOrganisationId={String(ownForClients?.organisationId ?? "")} canBulkStart={canBulkStart} />}

        {(fitPreview?.targetSummary || grant.description || grant.objectives) && (
          <GrantSection title="What it funds" defaultOpen>
            <div className="space-y-4">
              {fitPreview?.targetSummary && (
                <p className="text-base leading-relaxed text-[#243a5a]">{fitPreview.targetSummary}</p>
              )}
              {((grant.sectors ?? []).length > 0 || (grant.regions ?? []).length > 0 || fitPreview?.opportunityType) && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {fitPreview?.opportunityType && <GrantTag kind="type">{fitPreview.opportunityType}</GrantTag>}
                    {(grant.regions ?? []).map((r: string) => (
                      <GrantTag key={`region-${r}`} kind="place">{r}</GrantTag>
                    ))}
                    {(grant.sectors ?? []).map((s: string) => (
                      <GrantTag key={`sector-${s}`} kind="sector">{s}</GrantTag>
                    ))}
                  </div>
                  <GrantTagKey
                    kinds={[
                      ...(fitPreview?.opportunityType ? (["type"] as const) : []),
                      ...((grant.regions ?? []).length > 0 ? (["place"] as const) : []),
                      ...((grant.sectors ?? []).length > 0 ? (["sector"] as const) : []),
                    ]}
                  />
                </div>
              )}
              {grant.description && grant.description !== fitPreview?.targetSummary && (
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
                  {grant.description}
                </p>
              )}
              {grant.objectives && (
                <div>
                  <h3 className="mb-1 text-sm font-semibold">Objectives and conditions</h3>
                  <p className="whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
                    {String(grant.objectives).slice(0, 1500)}
                  </p>
                </div>
              )}
            </div>
          </GrantSection>
        )}

        {(grant.eligibility || (grant.applicantTypes as string[] | undefined)?.length) && (
          <GrantSection title="Who can apply">
            {grant.eligibility && (
              <p className="break-words text-sm leading-relaxed text-muted-foreground">{grant.eligibility}</p>
            )}
            {(grant.applicantTypes as string[] | undefined)?.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(grant.applicantTypes as string[]).map((t: string) => (
                  <GrantTag key={t} kind="applicant">{t}</GrantTag>
                ))}
              </div>
            ) : null}
          </GrantSection>
        )}

        {profileId && (hasProfile || criteriaEnabled()) && (
          <GrantSection title="Your fit in detail" hint="What to check, and how to strengthen your application">
            <div className="space-y-5">
              {!criteriaEnabled() && fitPreview?.whyNotSuggested?.length ? (
                <div>
                  <h3 className="text-sm font-semibold">To strengthen your position</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#243a5a]">
                    {fitPreview.whyNotSuggested.slice(0, 6).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  {fitPreview.nextAction && (
                    <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900">
                      Next: {fitPreview.nextAction}
                    </p>
                  )}
                </div>
              ) : null}
              {applicationPriority && <ApplicationPriorityPanel priority={applicationPriority} />}
              {criteriaEnabled() ? (
                <>
                  <CriteriaPanel grantId={grant.id} />
                  <PreparationChecklist grantId={grant.id} />
                </>
              ) : (
                <>
                  <GrantSourceReview grantId={grant.id} />
                  <EligibilityCard
                    key={`${grant.id}:${profileId}:${profileHashForEligibility(profile as Record<string, unknown>)}`}
                    grantId={grant.id}
                    applicationId={existingApplication?.id}
                    grantAutoImproveEnabled={grantAutoImproveEnabled}
                    initialResult={initialEligibilityResult}
                  />
                </>
              )}
            </div>
          </GrantSection>
        )}

        <GrantAdvisers grant={grant} />

        <GrantSection title="Funder link" hint={detailUrl ? "Change the page we open for this grant" : "Add the funder's own page for this grant"}>
          <EditApplicationUrl grantId={grant.id} applicationUrl={applicationStartUrl ?? detailUrl} />
          {!detailUrl && (
            <p className="mt-2 text-sm text-muted-foreground">
              We only open the funder&apos;s own website. Paste the funder&apos;s page for this grant to add it.
            </p>
          )}
        </GrantSection>

        {hasProfile && profileId && (
          <div className="rounded-2xl border bg-card px-4 py-3 shadow-sm sm:px-6">
            <p className="mb-2 text-sm font-semibold text-[#071a3a]">Done with this one?</p>
            <GrantStateActions grantId={grant.id} />
          </div>
        )}
      </div>
    </div>
  );
}
