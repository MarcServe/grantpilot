import {
  isGrantAggregatorClassificationReason,
  isGrantAggregatorUrl,
} from "@/lib/grant-application-url-quality";
import {
  getGrantFreshnessStatus,
  type GrantFreshnessStatus,
} from "@/lib/grant-freshness";
import { checkUrlHealth, type HealthCheckResult } from "@/lib/url-health-check";
import { getGrantDataQualityIssue } from "@/lib/grant-data-quality";
import { isOpenAllYear, openAllYearScheme } from "@/lib/open-all-year-schemes";

export type GrantActionabilityInput = {
  id?: string | null;
  applicationUrlQualityReason?: string | null;
  opportunityType?: string | null;
  name?: string | null;
  funder?: string | null;
  deadline?: string | Date | null;
  applicationUrl?: string | null;
  detailUrl?: string | null;
  directApplicationUrl?: string | null;
  source?: string | null;
  url_status?: string | null;
  urlStatus?: string | null;
  eligibility?: string | null;
  description?: string | null;
  objectives?: string | null;
  deadlineType?: string | null;
};

export type GrantActionabilityStatus = GrantFreshnessStatus & {
  requiresLiveVerification: boolean;
};

type SupabaseUpdateClient = {
  from: (table: string) => {
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => PromiseLike<unknown>;
    };
  };
};

type LiveCheck = (
  url: string,
  context: GrantActionabilityInput,
) => Promise<HealthCheckResult>;

function startOfDay(value: Date): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function parseDateValue(value?: string | Date | null): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function hasFutureDeadline(
  deadline?: string | Date | null,
  now = new Date(),
): boolean {
  const parsed = parseDateValue(deadline);
  return Boolean(parsed && startOfDay(parsed) >= startOfDay(now));
}

export function getGrantActionabilityStatus(
  grant: GrantActionabilityInput,
  now = new Date(),
): GrantActionabilityStatus {
  const freshness = getGrantFreshnessStatus(grant, now);
  if (!freshness.usable) {
    return {
      ...freshness,
      requiresLiveVerification: false,
    };
  }

  const status = grant.url_status ?? grant.urlStatus ?? "unknown";
  const requiresLiveVerification =
    status === "unknown" &&
    Boolean(grant.applicationUrl?.trim()) &&
    !hasFutureDeadline(grant.deadline, now);

  return {
    ...freshness,
    requiresLiveVerification,
  };
}

async function markGrantUrlStatus(
  supabase: SupabaseUpdateClient | undefined,
  grantId: string | null | undefined,
  result: HealthCheckResult,
): Promise<void> {
  if (!supabase || !grantId) return;
  try {
    await supabase
      .from("Grant")
      .update({
        url_status: result.status,
        url_checked_at: new Date().toISOString(),
      })
      .eq("id", grantId);
  } catch (error) {
    console.warn("[grant-actionability] failed to persist URL status", error);
  }
}

export async function verifyGrantActionable(
  grant: GrantActionabilityInput,
  options?: {
    supabase?: SupabaseUpdateClient;
    check?: LiveCheck;
    now?: Date;
  },
): Promise<GrantActionabilityStatus> {
  const base = getGrantActionabilityStatus(grant, options?.now);
  if (!base.usable || !base.requiresLiveVerification) return base;

  const applicationUrl = grant.applicationUrl?.trim();
  if (!applicationUrl) return base;

  const check = options?.check ?? checkUrlHealth;
  const result = await check(applicationUrl, grant);
  if (result.status === "dead" || result.status === "expired") {
    await markGrantUrlStatus(options?.supabase, grant.id, result);
    const status = getGrantFreshnessStatus(
      {
        ...grant,
        url_status: result.status,
      },
      options?.now,
    );
    return {
      ...status,
      requiresLiveVerification: false,
      message: status.message ?? result.reason,
    };
  }

  if (result.status === "live") {
    await markGrantUrlStatus(options?.supabase, grant.id, result);
  }

  return {
    ...base,
    requiresLiveVerification: false,
  };
}

export function isGrantActionableNow(
  grant: GrantActionabilityInput,
  now = new Date(),
): boolean {
  return (
    !isResearchResource(grant) &&
    !getGrantDataQualityIssue(grant, now) &&
    getGrantActionabilityStatus(grant, now).usable
  );
}

export function isResearchResource(grant: GrantActionabilityInput): boolean {
  return (
    /^(directory|guide|research_resource)$/i.test(
      grant.opportunityType ?? "",
    ) ||
    isGrantAggregatorClassificationReason(grant.applicationUrlQualityReason) ||
    isGrantAggregatorUrl(grant.applicationUrl) ||
    /\b(funding guide|funding finder|finance support finder|grant directory)\b/i.test(
      grant.name ?? "",
    )
  );
}

/**
 * The bar for anything shown, matched or emailed to a user: the grant is actionable AND either
 * has a known closing date that has not passed, or has evidence that it is open all year.
 * Any other grant with no recorded deadline may already have closed, so it is held back until
 * its deadline is found on the funder's own page.
 *
 * Background processing (source review, intelligence extraction) keeps using
 * isGrantActionableNow so those jobs can still find the missing deadline.
 */
/**
 * A closing date of 31 December that no funder page confirmed is a placeholder, not a deadline:
 * discovery sets it when a source gives no date (e.g. "Innovate UK Smart Grants", "ROSES 2025",
 * "EIC 2024 Work Programme" all read 31 Dec 2026). It is treated as no date at all.
 */
export function hasPlaceholderDeadline(grant: Pick<GrantActionabilityInput, "deadline" | "deadlineType">): boolean {
  if (String(grant.deadlineType ?? "").toLowerCase() === "fixed") return false;
  const parsed = parseDateValue(grant.deadline);
  if (!parsed) return false;
  // Stored dates carry no timezone, so read the calendar date as written.
  const day = typeof grant.deadline === "string" ? grant.deadline.slice(0, 10) : parsed.toISOString().slice(0, 10);
  return day.endsWith("-12-31");
}

export function isGrantRecommendableNow(
  grant: GrantActionabilityInput,
  now = new Date(),
  options: { allowPlaceholderDeadline?: boolean } = {},
): boolean {
  // A scheme on the verified open-all-year list carries its own official link, so a record that
  // was only discovered through a third-party listing is still acceptable.
  if (openAllYearScheme(grant) && !grant.deadline) {
    return getGrantActionabilityStatus(grant, now).usable;
  }
  if (!isGrantActionableNow(grant, now)) return false;
  if (hasPlaceholderDeadline(grant) && !options.allowPlaceholderDeadline) return isOpenAllYear({ ...grant, deadline: null });
  return hasFutureDeadline(grant.deadline, now) || isOpenAllYear(grant);
}
