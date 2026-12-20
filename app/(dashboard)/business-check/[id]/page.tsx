import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getActiveOrg } from "@/lib/auth";
import { getCheck } from "@/lib/business-check/store";
import { CheckReport } from "@/components/business-check/check-report";
import { RunCheckButton } from "@/components/business-check/run-check-button";
import { PrintButton } from "@/components/business-check/print-button";
import { ClientProfileButton } from "@/components/business-check/client-profile-button";
import { clientProfileIdsByCompany } from "@/lib/client-profiles";

export const metadata: Metadata = { title: "Business check | GrantsCopilot" };
export const dynamic = "force-dynamic";

/** One saved check, as the organisation that ran it sees it, with a PDF download. */
export default async function SavedCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orgId } = await getActiveOrg();
  const check = await getCheck(orgId, id);
  if (!check) notFound();
  const adviser = check.audience === "adviser";
  const clientProfiles = adviser ? await clientProfileIdsByCompany(orgId) : new Map<string, string>();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div data-print-hidden className="flex flex-wrap items-center justify-between gap-3">
        <Link href={adviser ? "/business-check/clients" : "/business-check"} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {adviser ? "Client checks" : "Your business check"}
        </Link>
        <div className="flex flex-wrap items-start gap-2">
          {adviser && <ClientProfileButton checkId={check.id} hasProfile={clientProfiles.has(check.companyNumber)} />}
          <PrintButton />
          <RunCheckButton refresh audience={check.audience} companyNumber={check.companyNumber} label="Run again" />
        </div>
      </div>
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-blue-700">{adviser ? "Client check" : "Business check"} · GrantsCopilot</p>
        <h1 className="text-2xl font-bold tracking-tight text-[#071a3a] sm:text-[28px]">{check.companyName}</h1>
      </header>
      <CheckReport check={check} />
    </div>
  );
}
