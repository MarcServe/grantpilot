import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Landmark, Layers, ShieldCheck, Waypoints } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { SituationHelper } from "@/components/marketing/situation-helper";
import { getBlockerCounts, type BlockerCounts } from "@/lib/blocker-counts";

export const metadata: Metadata = {
  title: "Complex funding situation? Find funding that fits | GrantsCopilot",
  description:
    "Poor credit, a young or established company, no match funding or a past rejection? See how many open UK funding options stay open to you, and what to check first.",
  alternates: { canonical: "/navigate-complexity" },
  openGraph: {
    title: "Complex funding situation? Find funding that fits your circumstances",
    description: "See which open UK funding options stay open to you, grouped by your circumstances, with a checklist.",
    images: ["/grantscopilot-social-preview.png"],
  },
};

// The counts are refreshed once a day.
export const revalidate = 86400;

const n = (value: number) => value.toLocaleString("en-GB");

async function loadCounts(): Promise<BlockerCounts | null> {
  try {
    return await getBlockerCounts();
  } catch (error) {
    console.error("[navigate-complexity] counts", error);
    return null;
  }
}

export default async function NavigateComplexityPage() {
  const counts = await loadCounts();

  const proof = counts
    ? [
        { icon: Layers, figure: n(counts.total), label: "Open UK funding options", note: "Checked and open to apply today" },
        { icon: ShieldCheck, figure: n(counts.byCircumstance.poor_credit.total), label: "No credit check or personal guarantee", note: "Grants, not loans: nothing to repay" },
        { icon: Waypoints, figure: n(counts.byCircumstance.no_match_funding.total), label: "Don't ask for match funding", note: "No money of your own required" },
        { icon: Landmark, figure: n(counts.governmentBacked), label: "Backed by government or public bodies", note: "Innovate UK, councils, British Business Bank and more" },
      ]
    : [];

  return (
    <MarketingShell>
      <section className="mx-auto grid max-w-[1480px] gap-8 px-4 pb-10 pt-2 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:px-10 lg:pt-6">
        <div className="min-w-0">
          <h1 className="text-[40px] font-black leading-[1.02] tracking-tight sm:text-[56px] lg:text-[64px]">
            Complex funding situation?
          </h1>
          <p className="mt-4 text-xl font-black tracking-tight sm:text-2xl">
            Find funding that <span className="text-[#20a66b]">fits your circumstances.</span>
          </p>
          <p className="mt-2 max-w-xl text-base text-[#2f4a72]">
            {counts
              ? `Explore ${n(counts.total)} open UK funding options and get guidance on complex eligibility, from poor credit to company age.`
              : "Explore open UK funding options and get guidance on complex eligibility, from poor credit to company age."}
          </p>
          <div className="mt-6">
            <SituationHelper resultsTargetId="situation-results" />
          </div>
        </div>

        <div className="hidden min-w-0 lg:block">
          <div className="sticky top-6 flex flex-col items-center rounded-3xl border border-[#d8e2f2] bg-white p-10 shadow-[0_20px_45px_rgba(7,26,58,0.06)]">
            <Image src="/logogc.png" alt="" width={740} height={699} className="h-auto w-full max-w-md object-contain" priority />
            <p className="mt-4 text-center text-lg font-bold">
              Find it. Fill it. Fund it. <span className="text-[#20a66b]">On autopilot.</span>
            </p>
            <Link href="/how-it-works" className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#d8e2f2] px-5 py-2.5 text-sm font-bold hover:border-[#9db8e8]">
              See how it works <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* The funding plan appears here, full width, once the visitor runs the helper. */}
      <div id="situation-results" className="mx-auto max-w-[1480px] px-4 empty:hidden sm:px-6 lg:px-10 [&:not(:empty)]:mb-10" />

      {proof.length > 0 && (
        <section aria-label="What's open to you" className="mx-auto max-w-[1480px] px-4 sm:px-6 lg:px-10">
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {proof.map((item) => (
              <li key={item.label} className="flex gap-3 rounded-2xl border border-[#d8e2f2] bg-white p-4 shadow-sm">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#2167e8]">
                  <item.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-3xl font-black leading-tight tracking-tight text-[#2167e8]">{item.figure}</span>
                  <span className="block font-bold">{item.label}</span>
                  <span className="block text-sm text-slate-600">{item.note}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="journey" className="mx-auto mt-14 max-w-[1480px] px-4 sm:px-6 lg:px-10">
        <h2 id="journey" className="text-center text-3xl font-black tracking-tight sm:text-4xl">
          From complex circumstances to a <span className="text-[#20a66b]">clear funding plan</span>
        </h2>
        <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-5">
          {[
            { step: "01", title: "Tell us about your business", body: "Describe what makes funding difficult in your own words. Add your website if you like, and we'll read it for you." },
            { step: "02", title: "Understand your options", body: "See the routes that stay open to you, grouped by your circumstances, with a live count for each." },
            { step: "03", title: "Choose your next step", body: "Work through a short eligibility checklist, then apply with your Business DNA filling in the forms." },
          ].map((item) => (
            <li key={item.step} className="relative rounded-2xl border border-[#d8e2f2] bg-white px-5 pb-6 pt-10 text-center shadow-sm">
              <span className="absolute -top-6 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-4 border-white bg-[#2167e8] text-base font-black text-white shadow-[0_10px_22px_rgba(33,103,232,0.35)]">
                {item.step}
              </span>
              <h3 className="text-lg font-black uppercase tracking-tight">{item.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{item.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="circumstances" className="mx-auto mt-14 max-w-[1480px] px-4 sm:px-6 lg:px-10">
        <h2 id="circumstances" className="text-2xl font-black tracking-tight sm:text-3xl">Common situations we help with</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {[
            {
              title: "Poor credit",
              body: "Most grants don't run a credit check or ask for a personal guarantee, because there's nothing to repay. We show you those first and flag the loans that do check.",
              figure: counts ? `${n(counts.byCircumstance.poor_credit.total)} open options with no credit check` : null,
            },
            {
              title: "Company age limits",
              body: "Some schemes want two or more years of trading; others are only for young firms. We read the funder's rules and show which stay open to a company your age.",
              figure: counts ? `${n(counts.byCircumstance.new_company.total)} don't ask for a minimum trading period` : null,
            },
            {
              title: "No match funding",
              body: "Many funders want you to put in part of the cost. We separate out the options that fund the whole amount.",
              figure: counts ? `${n(counts.byCircumstance.no_match_funding.total)} don't ask for match funding` : null,
            },
            {
              title: "Turned down before",
              body: "A past rejection rarely stops you applying elsewhere or again. We help you use the feedback and pick options where your application is stronger.",
              figure: null,
            },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-[#d8e2f2] bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-lg font-black">
                <ClipboardCheck className="h-5 w-5 text-[#20a66b]" aria-hidden="true" />
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm text-slate-700">{item.body}</p>
              {item.figure && <p className="mt-2 text-sm font-bold text-[#2167e8]">{item.figure}</p>}
            </div>
          ))}
        </div>
      </section>

      {counts && (
        <section className="mx-auto mt-10 max-w-[1480px] px-4 sm:px-6 lg:px-10">
          <details className="rounded-xl border border-[#d8e2f2] bg-white p-4 text-sm text-slate-700">
            <summary className="cursor-pointer font-bold text-[#071a3a]">How we count these</summary>
            <p className="mt-2">
              Counted on {new Date(counts.countedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} from open UK funding
              options that have a live application route. For {n(counts.readFromFunderPage)} of the {n(counts.total)}, we&apos;ve read the funder&apos;s own
              page and its stated terms decide. For the rest, we go by the listing: a grant that isn&apos;t repaid needs no credit check or personal guarantee,
              and a listing that never mentions match funding or a minimum trading period is counted as not asking for one. A count is a guide to
              what stays open to you, not a promise of eligibility; the funder always decides.
            </p>
          </details>
        </section>
      )}
    </MarketingShell>
  );
}
