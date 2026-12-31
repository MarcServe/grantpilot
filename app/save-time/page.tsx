import type { Metadata } from "next";
import Image from "next/image";
import { BellRing, Clock, FileCheck2, Layers } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { StartWithWebsite } from "@/components/marketing/start-with-website";
import { HowWeCount, JourneySteps, PageHero, ProofTiles, formatCount as n } from "@/components/marketing/blocker-page-parts";
import { getBlockerCounts, QUICK_APPLY_MINUTES, type BlockerCounts } from "@/lib/blocker-counts";

export const metadata: Metadata = {
  title: "Short on time? Funding matched and forms filled for you | GrantsCopilot",
  description:
    "Add your website once. GrantsCopilot matches you to open UK funding every day, shows how long each takes to apply for, and fills in the forms.",
  alternates: { canonical: "/save-time" },
  openGraph: {
    title: "Short on time? Let funding come to you",
    description: "Matched every day, with the time each takes to apply for, and the forms filled in for you.",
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
            Let funding <span className="text-[#20a66b]">come to you.</span>
          </>
        }
        intro={
          counts
            ? `Add your website once. We match you against ${n(counts.total)} open UK funding options every day, tell you how long each takes to apply for, and fill in the forms.`
            : "Add your website once. We match you against open UK funding every day, tell you how long each takes to apply for, and fill in the forms."
        }
        aside={
          <div className="hidden rounded-3xl border border-[#d8e2f2] bg-white p-10 shadow-[0_20px_45px_rgba(7,26,58,0.06)] lg:flex lg:flex-col lg:items-center">
            <Image src="/logogc.png" alt="" width={740} height={699} className="h-auto w-full max-w-md object-contain" priority />
            <p className="mt-4 text-center text-lg font-bold">
              Find it. Fill it. Fund it. <span className="text-[#20a66b]">On autopilot.</span>
            </p>
          </div>
        }
      >
        <StartWithWebsite isSignedIn={false} flow="one-and-done" />
      </PageHero>

      {counts && (
        <ProofTiles
          label="Time saved"
          items={[
            { icon: Layers, figure: n(counts.total), label: "Open UK options checked daily", note: "You hear only when one fits" },
            { icon: Clock, figure: n(counts.quickToApply), label: `Under ${hours} hours to apply`, note: "With your Business DNA filled in" },
            { icon: FileCheck2, figure: "1", label: "Business DNA, every form", note: "Your answers are reused for each application" },
            { icon: BellRing, figure: "7 · 3 · 1", label: "Days' deadline reminders", note: "By email or WhatsApp" },
          ]}
        />
      )}

      <JourneySteps
        heading={
          <>
            From a busy week to <span className="text-[#20a66b]">applications done</span>
          </>
        }
        steps={[
          { title: "Add your website", body: "We read it and build your Business DNA in minutes. Check it once; it's reused for every application." },
          { title: "See what fits, and how long", body: "Your matches arrive by email, each with an honest time to apply, so you start with the quick wins." },
          { title: "We fill it in, you approve", body: "GrantsCopilot fills in the funder's forms from your Business DNA. You review and send." },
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
