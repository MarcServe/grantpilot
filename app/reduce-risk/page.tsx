import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Clock, Landmark, ShieldCheck, UserRound } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { EnquiryForm } from "@/components/marketing/enquiry-form";
import { HowWeCount, JourneySteps, PageHero, ProofTiles, formatCount as n } from "@/components/marketing/blocker-page-parts";
import { getBlockerCounts, type BlockerCounts } from "@/lib/blocker-counts";

export const metadata: Metadata = {
  title: "Funding with no personal risk | GrantsCopilot",
  description:
    "Find UK funding that needs no personal guarantee, much of it backed by government, and talk it through with a 1:1 adviser before you apply.",
  alternates: { canonical: "/reduce-risk" },
  openGraph: {
    title: "Worried about the risk? Find funding with no personal guarantee",
    description: "Open UK funding options that need no personal guarantee, many backed by government.",
    images: ["/grantscopilot-social-preview.png"],
  },
};

export const revalidate = 86400;

async function loadCounts(): Promise<BlockerCounts | null> {
  try {
    return await getBlockerCounts();
  } catch (error) {
    console.error("[reduce-risk] counts", error);
    return null;
  }
}

export default async function ReduceRiskPage() {
  const counts = await loadCounts();

  return (
    <MarketingShell>
      <PageHero
        title="Worried about the risk?"
        lead={
          <>
            Funding with <span className="text-[#20a66b]">no personal risk.</span>
          </>
        }
        intro={
          counts
            ? `${n(counts.noPersonalGuarantee)} of the ${n(counts.total)} open UK funding options need no personal guarantee, and ${n(counts.governmentBacked)} are backed by government or public bodies. See which fit your business, and talk them through with an adviser first.`
            : "See open UK funding that needs no personal guarantee, much of it backed by government, and talk it through with an adviser first."
        }
        aside={
          <div className="rounded-3xl border border-[#d8e2f2] bg-white p-6 shadow-[0_20px_45px_rgba(7,26,58,0.06)] sm:p-8">
            <h2 className="text-xl font-black tracking-tight">What you can count on</h2>
            <ul className="mt-4 space-y-4">
              {[
                { icon: ShieldCheck, title: "Low-risk options first", body: "We show options with no personal guarantee and nothing to repay before any loan, and flag the ones that ask for security." },
                { icon: BadgeCheck, title: "Only what the funder needs", body: "Your Business DNA is built from your website and the answers you choose to give. Skip anything you'd rather not share." },
                { icon: UserRound, title: "You stay in control", body: "Nothing is sent to a funder until you decide. You can review every application before it goes." },
                { icon: Landmark, title: "Government-backed routes", body: "Innovate UK, councils, the British Business Bank and other public bodies, clearly marked." },
              ].map((item) => (
                <li key={item.title} className="flex gap-3">
                  <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-[#20a66b]" aria-hidden="true" />
                  <span>
                    <span className="block font-bold">{item.title}</span>
                    <span className="block text-sm text-slate-600">{item.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        }
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/find-funding" className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#2167e8] px-6 font-bold text-white shadow-[0_12px_24px_rgba(33,103,232,0.25)] hover:bg-[#1858cf]">
            See my low-risk options <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <a href="#adviser" className="inline-flex h-12 items-center rounded-lg border border-[#c9d8ef] bg-white px-6 font-bold hover:border-[#9db8e8]">
            Talk to an adviser
          </a>
        </div>
      </PageHero>

      {counts && (
        <ProofTiles
          label="Low-risk funding open now"
          items={[
            { icon: ShieldCheck, figure: n(counts.noPersonalGuarantee), label: "No personal guarantee", note: "Your home and savings aren't on the line" },
            { icon: Landmark, figure: n(counts.governmentBacked), label: "Backed by government or public bodies", note: "Innovate UK, councils, British Business Bank and more" },
            { icon: BadgeCheck, figure: n(counts.noPersonalGuaranteeAndGovernmentBacked), label: "Both: public money, no guarantee", note: "The lowest-risk routes we track" },
            { icon: Clock, figure: n(counts.quickAndNoPersonalGuarantee), label: "No guarantee and quick to apply", note: "Under 2 hours' work with your Business DNA" },
          ]}
        />
      )}

      <JourneySteps
        heading={
          <>
            From worry to a <span className="text-[#20a66b]">safe next step</span>
          </>
        }
        steps={[
          { title: "Tell us about your business", body: "Add your website. We read it and build your Business DNA; you check it and add only what you're happy to share." },
          { title: "See only low-risk options", body: "Options with no personal guarantee and public backing come first, with what each one asks of you in plain words." },
          { title: "Talk it through, then apply", body: "Book a 1:1 call with an adviser if you want a second opinion, then apply with the forms filled in for you." },
        ]}
      />

      <section id="adviser" aria-labelledby="adviser-heading" className="mx-auto mt-14 grid max-w-[1480px] scroll-mt-6 gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:px-10">
        <div>
          <h2 id="adviser-heading" className="text-2xl font-black tracking-tight sm:text-3xl">Talk to an adviser 1:1</h2>
          <p className="mt-2 text-slate-700">
            Not sure an option is right for you? Ask for a call with a funding adviser. We&apos;ll go through your options, what each funder asks of you, and
            any terms to watch, before you commit to anything.
          </p>
          <p className="mt-3 text-sm text-slate-600">Free to ask. We&apos;ll reply within two working days.</p>
        </div>
        <EnquiryForm kind="adviser" />
      </section>

      {counts && (
        <HowWeCount counts={counts}>
          For the rest, a grant that isn&apos;t repaid is counted as needing no personal guarantee; loans and equity never are. &ldquo;Government or
          public bodies&rdquo; means a funder on our list of UK government departments, agencies, devolved governments, councils and public funds.
        </HowWeCount>
      )}
    </MarketingShell>
  );
}
