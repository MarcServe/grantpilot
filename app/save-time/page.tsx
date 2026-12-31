import type { Metadata } from "next";
import { Clock, FileCheck2, Layers, Timer } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { StartWithWebsite } from "@/components/marketing/start-with-website";
import { HowWeCount, JourneySteps, PageHero, ProofAside, formatCount as n } from "@/components/marketing/blocker-page-parts";
import { getBlockerCounts, QUICK_APPLY_MINUTES, type BlockerCounts } from "@/lib/blocker-counts";

export const metadata: Metadata = {
  title: "Short on time? One and done: matched, filled in, sent | GrantsCopilot",
  description:
    "Add your website once. GrantsCopilot finds the UK funding that fits, fills in the forms, and you approve. No searching, no checking back every day.",
  alternates: { canonical: "/save-time" },
  openGraph: {
    title: "Short on time? Add your details once. We do the rest.",
    description: "We find your matches, fill in the forms, and you approve. One and done.",
    images: ["/grantscopilot-social-preview.png"],
  },
};

export const revalidate = 86400;

async function loadCounts(): Promise<BlockerCounts | null> {
  try {
    return await getBlockerCounts();
  } catch (error) {
    console.error("[save-time] counts", error);
    return null;
  }
}

export default async function SaveTimePage() {
  const counts = await loadCounts();
  const hours = QUICK_APPLY_MINUTES / 60;

  return (
    <MarketingShell>
      <PageHero
        title="Short on time?"
        lead={
          <>
            Add your details once. <span className="text-[#20a66b]">We do the rest.</span>
          </>
        }
        intro={
          counts
            ? `One and done: add your website, we find your matches from ${n(counts.total)} open UK funding options, fill in the forms, and you approve. No searching, and no checking back every day.`
            : "One and done: add your website, we find your matches, fill in the forms, and you approve. No searching, and no checking back every day."
        }
        aside={
          <ProofAside
            label="Time saved"
            cardLink={{ href: "/how-it-works", text: "See how it works" }}
            tiles={[
              { icon: Timer, figure: "30 mins", label: "Of your time", note: "From funding to a prepared application" },
              { icon: FileCheck2, figure: "1", label: "Business DNA for every form", note: "Your answers are reused, never retyped" },
              ...(counts
                ? [
                    { icon: Layers, figure: n(counts.total), label: "Open UK options searched for you", note: "You don't have to look" },
                    { icon: Clock, figure: n(counts.quickToApply), label: `Under ${hours} hours to apply`, note: "With your Business DNA filled in" },
                  ]
                : []),
            ]}
          />
        }
      >
        <StartWithWebsite isSignedIn={false} flow="one-and-done" />
      </PageHero>

      <JourneySteps
        heading={
          <>
            One and done: <span className="text-[#20a66b]">details in, application out</span>
          </>
        }
        steps={[
          { title: "Add your details once", body: "Add your website. We read it and build your Business DNA in minutes. Check it once; it's reused for every application." },
          { title: "We find your matches", body: "We pick the funding that fits, quickest first, with an honest time to apply for each. Nothing to search or check back on." },
          { title: "We fill it in. Done.", body: "GrantsCopilot fills in the funder's forms from your Business DNA. You approve, and it's done." },
        ]}
      />

      {counts && (
        <HowWeCount counts={counts}>
          &ldquo;Under {hours} hours&rdquo; uses the same &ldquo;Time to apply&rdquo; estimate you see on each option, for a business whose Business DNA is
          complete. Scored competitions, such as Innovate UK&apos;s, are never counted as quick, whatever the listing says.
        </HowWeCount>
      )}
    </MarketingShell>
  );
}
