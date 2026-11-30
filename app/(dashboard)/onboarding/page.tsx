import { getActiveOrg } from "@/lib/auth";
import { StartWizard } from "@/components/onboarding/start-wizard";

export const dynamic = "force-dynamic";

/** Guided start: read the website, confirm the Business DNA, see the first matches. */
export default async function OnboardingPage() {
  const { org } = await getActiveOrg();
  const profile = org.profiles?.[0] as { websiteUrl?: string | null } | undefined;
  return (
    <div className="px-0 py-2 sm:px-2 sm:py-4">
      <StartWizard existingWebsite={profile?.websiteUrl?.trim() || null} />
    </div>
  );
}
