import { getActiveOrg } from "@/lib/auth";
import { advisingOrganisationIds, loadBusinessRequests, requestProblem, type BusinessRequest } from "@/lib/adviser-requests";
import type { AskState } from "@/components/advisers/ask-adviser-button";

export type AskContext = {
  supported: boolean;
  requests: BusinessRequest[];
  stateFor: (adviserOrganisationId: string) => AskState;
};

/** What the signed-in business can do on each adviser card: ask, already asked, already advised, or why not. */
export async function loadAskContext(): Promise<AskContext> {
  const { orgId, org, role } = await getActiveOrg();
  const isAgency = String((org as { type?: string }).type ?? "").toUpperCase() === "AGENCY";
  const [{ supported, requests }, advising] = await Promise.all([loadBusinessRequests(orgId), isAgency ? Promise.resolve(new Set<string>()) : advisingOrganisationIds(orgId)]);
  const open = requests.filter((r) => r.status === "pending");
  const hasProfile = ((org as { profiles?: Array<{ isClient?: boolean; businessName?: string | null }> }).profiles ?? []).some((p) => p.isClient !== true && String(p.businessName ?? "").trim());
  return {
    supported,
    requests,
    stateFor(adviserOrganisationId) {
      if (!supported) return { kind: "blocked", reason: "" };
      if (open.some((r) => r.adviserOrganisationId === adviserOrganisationId)) return { kind: "sent" };
      if (advising.has(adviserOrganisationId)) return { kind: "advising" };
      const problem = requestProblem({
        role,
        businessIsAdviserAccount: isAgency,
        hasProfile,
        sameOrganisation: adviserOrganisationId === orgId,
        adviserListed: true,
        alreadyAdvising: false,
        openWithThisAdviser: false,
        openCount: open.length,
      });
      return problem ? { kind: "blocked", reason: problem } : { kind: "can" };
    },
  };
}
