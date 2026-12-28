import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { normaliseCompanyNumber } from "@/lib/company-record";
import { isFresh, latestCheck } from "@/lib/business-check/store";
import { CheckReport } from "@/components/business-check/check-report";
import { RunCheckButton } from "@/components/business-check/run-check-button";
import { PrintButton } from "@/components/business-check/print-button";
import { ProfileFillPanel } from "@/components/business-check/profile-fill-panel";
import { profileUpdatesFromCheck } from "@/lib/business-check/profile-fill";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hasClientsView } from "@/lib/account-type";

export const metadata: Metadata = { title: "Business check | GrantsCopilot" };
export const dynamic = "force-dynamic";

/** "Before you apply": what public records say about the business, rated, with what to fix. */
export default async function BusinessCheckPage() {
  const { orgId, profile, user } = await getActiveOrg();
  // Client checks are for adviser accounts and people with clients; regular businesses don't see the link.
  const showClientChecks = hasClientsView(user.memberships);
  const profileId = (profile as { id?: string } | null)?.id ?? undefined;
  const companyNumber = normaliseCompanyNumber(String((profile as { registrationNumber?: string | null } | null)?.registrationNumber ?? ""));
  const check = profileId ? await latestCheck(orgId, { profileId, audience: "self" }) : null;
  // What the check can add to the Business DNA, against the full profile row.
  const { data: fullProfile } = check && profileId
    ? await getSupabaseAdmin().from("BusinessProfile").select("*").eq("id", profileId).eq("organisationId", orgId).maybeSingle()
    : { data: null };
  const fillPlan = check && fullProfile ? profileUpdatesFromCheck(check, fullProfile as Record<string, unknown>) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">
            <ClipboardCheck className="h-7 w-7 text-blue-600" aria-hidden="true" /> Business check
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            What funders will see in your public records before you apply: company facts, filed accounts, ownership and secured debt, each rated, with
            what to fix and the questions you’re likely to be asked.
          </p>
        </div>
        <div data-print-hidden className="flex flex-wrap gap-2">
          {check && <PrintButton />}
          {check && <RunCheckButton refresh label={isFresh(check) ? "Run again (uses a check)" : "Run again"} />}
        </div>
      </header>

      {showClientChecks && (
        <Link
          data-print-hidden
          href="/business-check/clients"
          className="flex items-center justify-between gap-3 rounded-2xl border border-dashed bg-card px-4 py-3 text-sm transition-colors hover:border-blue-300"
        >
          <span>
            <span className="font-semibold text-[#071a3a]">Adviser, accelerator or partner?</span>{" "}
            <span className="text-muted-foreground">Check a client’s company before you meet them.</span>
          </span>
          <span className="shrink-0 font-semibold text-blue-700">Client checks →</span>
        </Link>
      )}

      {check && fillPlan && (fillPlan.fill.length > 0 || fillPlan.differs.length > 0) && (
        <ProfileFillPanel checkId={check.id} fill={fillPlan.fill} differs={fillPlan.differs} />
      )}

      {check ? (
        <CheckReport check={check} />
      ) : (
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-bold text-[#071a3a]">Check your business before you apply</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            We read your Companies House record and latest filed accounts, the same public records an Innovate UK adviser or a funder checks, and show
            what helps or hurts your chances. It takes about 15 seconds.
          </p>
          {!companyNumber && (
            <p className="mt-3 text-sm text-[#071a3a]">Enter your Companies House number, or add it to your Business DNA so future checks use it.</p>
          )}
          <div className="mt-4">
            <RunCheckButton needsNumber={!companyNumber} />
          </div>
        </section>
      )}
    </div>
  );
}
