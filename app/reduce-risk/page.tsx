import type { Metadata } from "next";
import { BadgeCheck, FileCheck2, Landmark, ShieldCheck } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { BookCallForm } from "@/components/marketing/book-call-form";
import { HowWeCount, JourneySteps, PageHero, ProofAside, formatCount as n, type MiniProof } from "@/components/marketing/blocker-page-parts";
import { getBlockerCounts, type BlockerCounts } from "@/lib/blocker-counts";
import { getSiteBookingUrl } from "@/lib/site-settings";

export const metadata: Metadata = {
  title: "Funding with no personal risk | GrantsCopilot",
  description:
    "Find UK funding that needs no personal guarantee and the fewest forms. Book a free 1:1 call with just your website.",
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
  const [counts, bookingUrl] = await Promise.all([loadCounts(), getSiteBookingUrl()]);

  // Proof under the card: no guarantee, and the fewest forms ("Time to apply" under 2 hours).
  const tiles: MiniProof[] = counts
    ? [
        { icon: ShieldCheck, figure: n(counts.noPersonalGuarantee), label: "No guarantee required", note: "Your home and savings aren't on the line" },
        { icon: FileCheck2, figure: n(counts.quickToApply), label: "Minimum forms", note: "Under 2 hours' work with your Business DNA" },
        { icon: Landmark, figure: n(counts.governmentBacked), label: "Backed by government", note: "Innovate UK, councils, British Business Bank" },
        { icon: BadgeCheck, figure: n(counts.quickAndNoPersonalGuarantee), label: "Both: no guarantee, minimum forms", note: "The lowest-risk, lowest-effort routes" },
      ]
    : [];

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
            ? `${n(counts.noPersonalGuarantee)} of the ${n(counts.total)} open UK funding options need no personal guarantee. Book a free call and we'll show you which fit your business, before you commit to anything.`
            : "Find open UK funding that needs no personal guarantee. Book a free call and we'll show you which fit your business, before you commit to anything."
        }
        aside={<ProofAside label="Low-risk funding open now" tiles={tiles} cardLink={{ href: "/find-funding", text: "See my low-risk options" }} />}
      >
        <div id="book-call" className="scroll-mt-6">
          <BookCallForm bookingUrl={bookingUrl} />
        </div>
      </PageHero>

      <JourneySteps
        heading={
          <>
            From worry to a <span className="text-[#20a66b]">safe next step</span>
          </>
        }
        steps={[
          { title: "Book a call with your website", body: "That's all we ask. Pick a time that suits you; we look at your business before the call." },
          { title: "See only low-risk options", body: "Options with no personal guarantee and the fewest forms come first, with what each one asks of you in plain words." },
          { title: "Apply with the forms filled in", body: "If one fits, GrantsCopilot fills in the funder's forms. Nothing is sent until you approve it." },
        ]}
      />

      {counts && (
        <HowWeCount counts={counts}>
          For the rest, a grant that isn&apos;t repaid is counted as needing no personal guarantee; loans and equity never are. &ldquo;Minimum
          forms&rdquo; means the &ldquo;Time to apply&rdquo; estimate on the option is under 2 hours for a business whose Business DNA is complete. &ldquo;Government or
          public bodies&rdquo; means a funder on our list of UK government departments, agencies, devolved governments, councils and public funds.
        </HowWeCount>
      )}
    </MarketingShell>
  );
}
