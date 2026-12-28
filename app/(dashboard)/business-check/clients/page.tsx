import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Briefcase } from "lucide-react";
import { redirect } from "next/navigation";
import { getActiveOrg } from "@/lib/auth";
import { hasClientsView } from "@/lib/account-type";
import { listChecks } from "@/lib/business-check/store";
import { clientProfileIdsByCompany } from "@/lib/client-profiles";
import { OpenWorkspaceButton } from "@/components/business-check/open-workspace-button";
import { RunCheckButton } from "@/components/business-check/run-check-button";

export const metadata: Metadata = { title: "Client checks | GrantsCopilot" };
export const dynamic = "force-dynamic";

/**
 * For advisers, accelerators and partners: the same business check on any UK company, worded for
 * the person preparing to meet it, with the checks already run listed below.
 */
export default async function ClientChecksPage() {
  const { orgId, user } = await getActiveOrg();
  // Only adviser accounts and people with clients; a regular business goes back to its own check.
  if (!hasClientsView(user.memberships)) redirect("/business-check");
  // Clients who accepted an invite: their own workspaces, which this user advises.
  const clientWorkspaces = user.memberships
    .filter((m) => (m as { role?: string }).role === "ADVISER")
    .map((membership) => {
      const m = membership as { organisationId?: string; organisation?: { name?: string; profiles?: Array<{ businessName?: string | null }> } };
      return { id: String(m.organisationId ?? ""), name: m.organisation?.profiles?.[0]?.businessName?.trim() || m.organisation?.name?.trim() || "Client workspace" };
    });
  const [checks, clientProfiles] = await Promise.all([listChecks(orgId, "adviser", 50), clientProfileIdsByCompany(orgId)]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link href="/business-check" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Your business check
      </Link>
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">
          <Briefcase className="h-7 w-7 text-blue-600" aria-hidden="true" /> Client checks
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          For advisers, accelerators and partners. Check any UK company before you meet it: public records rated, the risks to explore, support routes
          beyond grants, and sharp questions to ask the founder. Download each check as a PDF.
        </p>
      </header>

      <section aria-labelledby="new-client-check" className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 id="new-client-check" className="text-lg font-bold text-[#071a3a]">Check a company</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter its Companies House number.{" "}
          <a href="https://find-and-update.company-information.service.gov.uk/" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline">
            Find a company number
          </a>
          . Each new check counts towards your plan’s monthly checks; checking the same company again within 30 days doesn’t.
        </p>
        <div className="mt-3">
          <RunCheckButton audience="adviser" needsNumber />
        </div>
      </section>

      {clientWorkspaces.length > 0 && (
        <section aria-labelledby="client-workspaces" className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 id="client-workspaces" className="text-lg font-bold text-[#071a3a]">Client workspaces</h2>
          <p className="mt-1 text-sm text-muted-foreground">Clients who accepted your invite. Open one to prepare applications with them.</p>
          <ul className="mt-2 divide-y">
            {clientWorkspaces.map((workspace) => (
              <li key={workspace.id} className="flex items-center justify-between gap-3 py-3">
                <span className="truncate font-semibold text-[#071a3a]">{workspace.name}</span>
                <OpenWorkspaceButton organisationId={workspace.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="past-client-checks" className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 id="past-client-checks" className="text-lg font-bold text-[#071a3a]">Checks you’ve run</h2>
        {checks.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">None yet.</p>
        ) : (
          <ul className="mt-2 divide-y">
            {checks.map((check) => {
              const risks = check.facts.filter((f) => f.rating === "red").length;
              const toCheck = check.facts.filter((f) => f.rating === "amber").length;
              return (
                <li key={check.id}>
                  <Link href={`/business-check/${check.id}`} className="flex items-center gap-3 py-3 transition-colors hover:bg-blue-50/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-[#071a3a]">{check.companyName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {check.companyNumber} · {new Date(check.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {risks} risk
                        {risks === 1 ? "" : "s"}, {toCheck} to check
                        {clientProfiles.has(check.companyNumber) && <span className="ml-1 font-semibold text-blue-700">· Client profile</span>}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
