"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getProfile } from "@/app/(dashboard)/profile/actions";
import { loadTopMatches } from "@/lib/top-matches";
import { formatGrantFundingValue } from "@/lib/grant-value";
import { grantDeadlineDisplay } from "@/lib/grant-deadline-display";
import type { TopPickKind } from "@/lib/fit-checks";

const FUNDER_LOCATION_BY_COUNTRY: Record<string, string> = {
  "United Kingdom": "UK",
  Ireland: "EU",
  "European Union": "EU",
  "United States": "US",
  Canada: "CA",
  Australia: "AU",
};

function cleanWebsite(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (!/^https?:$/.test(url.protocol) || !/\.[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.origin + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return null;
  }
}

/** A readable placeholder name from the address, until the real one is read from the site. */
function nameFromWebsite(website: string): string {
  const host = new URL(website).hostname.replace(/^www\./, "");
  const label = host.split(".")[0] ?? host;
  return label.replace(/[-_]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Step 1 of onboarding: make sure the user has a business profile and record the website and
 * location on it. Existing values are never overwritten.
 */
export async function saveOnboardingWebsite(input: { website: string; location?: string }) {
  const website = cleanWebsite(input.website);
  if (!website) return { error: "Enter your business website, for example yourbusiness.co.uk" };

  const { orgId } = await getActiveOrg();
  const profile = (await getProfile()) as Record<string, unknown> & { id: string };
  const supabase = getSupabaseAdmin();
  const location = String(input.location ?? "").trim();
  const funderLocation = FUNDER_LOCATION_BY_COUNTRY[location];

  const updates: Record<string, unknown> = {};
  if (!String(profile.websiteUrl ?? "").trim()) updates.websiteUrl = website;
  if (location && !String(profile.country ?? "").trim()) updates.country = location;
  if (location && !String(profile.location ?? "").trim()) updates.location = location;
  if (funderLocation && !(Array.isArray(profile.funderLocations) && profile.funderLocations.length > 0)) {
    updates.funderLocations = [funderLocation];
  }
  const currentName = String(profile.businessName ?? "").trim();
  if (!currentName || /^(my business|untitled|new business)$/i.test(currentName)) {
    updates.businessName = nameFromWebsite(website);
  }

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase.from("BusinessProfile").update(updates).eq("id", profile.id).eq("organisationId", orgId);
    if (error) return { error: "We could not save your website. Please try again." };
    revalidatePath("/profile");
  }
  return { profileId: profile.id, website: String(updates.websiteUrl ?? profile.websiteUrl ?? website) };
}

export type OnboardingMatch = {
  grantId: string;
  kind: TopPickKind;
  name: string;
  funder: string;
  funding: string | null;
  time: string | null;
  deadline: string | null;
  score: number;
  checks: Array<{ label: string; status: "met" | "check" | "fail"; reason: string }>;
};

/** Step 3 of onboarding: the top options, once scoring has produced any. */
export async function getOnboardingMatches(): Promise<{ matches: OnboardingMatch[]; scored: number }> {
  const { orgId, profile } = await getActiveOrg();
  if (!profile?.id) return { matches: [], scored: 0 };
  const summary = await loadTopMatches(orgId, profile.id).catch(() => null);
  if (!summary) return { matches: [], scored: 0 };
  return {
    scored: summary.scannedCount,
    matches: summary.picks.map(({ kind, grant }) => {
      const funding = formatGrantFundingValue(grant.fundingValue ?? grant.amount ?? null)
        .replace(/ · verify terms$/, "")
        .replace(/^Listed /, "")
        .replace(/GBP\s?/, "£");
      const deadline = grantDeadlineDisplay(grant.deadline, undefined, { openAllYear: grant.openAllYear });
      return {
        grantId: grant.grantId,
        kind,
        name: grant.grantName,
        funder: grant.funder,
        funding: funding || null,
        time: grant.effort?.estimatedTimeLabel ? `~${grant.effort.estimatedTimeLabel}` : null,
        deadline: deadline.date || null,
        score: Math.round(grant.score),
        checks: grant.fitChecks
          ? [
              { label: "Company", ...grant.fitChecks.company },
              { label: "Funding", ...grant.fitChecks.funding },
              { label: "Terms", ...grant.fitChecks.terms },
            ]
          : [],
      };
    }),
  };
}
