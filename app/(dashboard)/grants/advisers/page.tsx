import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ADVISER_REGIONS, SPECIALISMS, listApprovedAdvisers, regionLabel, specialismLabel } from "@/lib/adviser-listing";
import { AdviserCard } from "@/components/advisers/adviser-card";
import { AskAdviserButton } from "@/components/advisers/ask-adviser-button";
import { YourRequests } from "@/components/advisers/your-requests";
import { loadAskContext } from "@/lib/adviser-ask-context";

export const metadata: Metadata = { title: "Find an adviser | GrantsCopilot" };
export const dynamic = "force-dynamic";

function href(specialism?: string | null, region?: string | null): string {
  const params = new URLSearchParams();
  if (specialism) params.set("specialism", specialism);
  if (region) params.set("region", region);
  const query = params.toString();
  return `/grants/advisers${query ? `?${query}` : ""}`;
}

/** Approved advisers, incubators and partners, filtered by grant area and region. */
export default async function FindAdviserPage({ searchParams }: { searchParams: Promise<{ specialism?: string; region?: string }> }) {
  const { specialism: rawSpecialism, region: rawRegion } = await searchParams;
  const specialism = SPECIALISMS.some((s) => s.key === rawSpecialism) ? rawSpecialism! : null;
  const region = ADVISER_REGIONS.some((r) => r.key === rawRegion) && rawRegion !== "uk" ? rawRegion! : null;
  const [advisers, ask] = await Promise.all([listApprovedAdvisers({ specialism, region }), loadAskContext()]);
  const chip = (on: boolean) =>
    `inline-flex min-h-10 shrink-0 items-center rounded-full border px-3 text-sm font-medium ${on ? "border-blue-600 bg-blue-600 text-white" : "bg-white text-[#243a5a] hover:bg-slate-50"}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:p-6">
      <div>
        <Link href="/grants" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Grants
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#071a3a]">Find an adviser</h1>
        <p className="mt-1 text-muted-foreground">
          Grant advisers, incubators and partners GrantsCopilot has checked. Each one lists the kinds of grants they help with and where they work.
        </p>
      </div>

      {ask.supported && <YourRequests requests={ask.requests} />}

      <nav aria-label="Grant area" className="space-y-2">
        <p className="text-sm font-semibold text-[#071a3a]">Grant area</p>
        <div className="flex flex-wrap gap-2">
          <Link href={href(null, region)} className={chip(!specialism)} aria-current={!specialism ? "page" : undefined}>All areas</Link>
          {SPECIALISMS.map((s) => (
            <Link key={s.key} href={href(s.key, region)} className={chip(specialism === s.key)} aria-current={specialism === s.key ? "page" : undefined}>
              {s.label}
            </Link>
          ))}
        </div>
      </nav>

      <nav aria-label="Region" className="space-y-2">
        <p className="text-sm font-semibold text-[#071a3a]">Where you are</p>
        <div className="flex flex-wrap gap-2">
          <Link href={href(specialism, null)} className={chip(!region)} aria-current={!region ? "page" : undefined}>Anywhere</Link>
          {ADVISER_REGIONS.filter((r) => r.key !== "uk").map((r) => (
            <Link key={r.key} href={href(specialism, r.key)} className={chip(region === r.key)} aria-current={region === r.key ? "page" : undefined}>
              {r.label}
            </Link>
          ))}
        </div>
      </nav>

      <section aria-live="polite" className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {advisers.length === 0
            ? "No advisers match yet."
            : `${advisers.length} adviser${advisers.length === 1 ? "" : "s"}`}
          {specialism && ` for ${specialismLabel(specialism)}`}
          {region && ` covering ${regionLabel(region)}`}
          {advisers.length === 0 && (specialism || region) && (
            <>
              {" "}
              <Link href="/grants/advisers" className="font-semibold text-blue-700 hover:underline">See all advisers</Link>
            </>
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {advisers.map((adviser) => (
            <AdviserCard
              key={adviser.organisationId}
              adviser={adviser}
              highlight={specialism ? [specialism] : []}
              action={ask.supported ? <AskAdviserButton adviserOrganisationId={adviser.organisationId} adviserName={adviser.name} state={ask.stateFor(adviser.organisationId)} /> : undefined}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
