import { getProfileMatchWindow } from "@/lib/profile-matches";
import { isGenericProgrammeName, pickTopMatches, type TopPickKind } from "@/lib/fit-checks";
import type { EligibleGrant } from "@/components/grants/eligible-grant-card";

export type TopMatchSummary = {
  picks: Array<{ kind: TopPickKind; grant: EligibleGrant }>;
  matchedCount: number;
  matchedCountIsMinimum: boolean;
  allChecksMetCount: number;
  scannedCount: number;
};

export const EMPTY_TOP_MATCHES: TopMatchSummary = {
  picks: [],
  matchedCount: 0,
  matchedCountIsMinimum: false,
  allChecksMetCount: 0,
  scannedCount: 0,
};

/** The top options shown on the dashboard, Grant matches and the onboarding wizard. */
export async function loadTopMatches(orgId: string, profileId: string): Promise<TopMatchSummary> {
  const preview = await getProfileMatchWindow(orgId, profileId, 0);
  const matched = [...preview.sections.suggested, ...preview.sections.within_reach];
  const picks = pickTopMatches(
    matched
      .filter(
        (grant) =>
          grant.fitChecks &&
          !grant.recordIssue &&
          (grant.deadline || grant.openAllYear) &&
          !isGenericProgrammeName(grant.grantName, grant.funder),
      )
      .map((grant) => ({
        grantId: grant.grantId,
        score: grant.score,
        minutes: grant.effort?.estimatedMinutes ?? null,
        fitChecks: grant.fitChecks!,
        grant,
      })),
  ).map((pick) => ({ kind: pick.kind, grant: pick.grant.grant }));
  return {
    picks,
    matchedCount: matched.length,
    matchedCountIsMinimum: preview.scannedCount === 80,
    allChecksMetCount: matched.filter((grant) => grant.fitChecks?.metCount === 3).length,
    scannedCount: preview.scannedCount,
  };
}
