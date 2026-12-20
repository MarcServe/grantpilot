"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { cleanBrandName } from "@/lib/partner-branding";
import { listingDecisionEmail } from "@/lib/adviser-specialisms";

/** Approve, decline or take down an adviser listing. Emails the adviser account's owners. */
export async function decideAdviserListing(organisationId: string, decision: "approved" | "rejected", reason?: string): Promise<{ error?: string; emailed?: number }> {
  if (!(await isAdmin())) return { error: "Only GrantsCopilot admins can do this." };
  const db = getSupabaseAdmin();
  const { data: org, error } = await db
    .from("Organisation")
    .update({ adviserListingStatus: decision, adviserListingReviewedAt: new Date().toISOString() })
    .eq("id", organisationId)
    .eq("type", "AGENCY")
    .not("adviserListingStatus", "is", null)
    .select("name, brandName")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!org) return { error: "That listing was not found." };

  const { data: owners } = await db.from("OrganisationMember").select("User(email)").eq("organisationId", organisationId).in("role", ["OWNER", "ADMIN"]);
  const emails = [
    ...new Set(
      ((owners ?? []) as Array<{ User?: { email?: string } | { email?: string }[] | null }>)
        .map((row) => (Array.isArray(row.User) ? row.User[0]?.email : row.User?.email) ?? "")
        .filter(Boolean)
    ),
  ];
  const name = cleanBrandName((org as { brandName?: string }).brandName) ?? cleanBrandName((org as { name?: string }).name) ?? "your organisation";
  const email = listingDecisionEmail({ decision, adviserName: name, reason: reason ?? null, appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com" });
  let emailed = 0;
  for (const to of emails) {
    const sent = await sendEmail(to, email.subject, email.html).catch(() => ({ success: false }));
    if (sent.success) emailed++;
  }
  revalidatePath("/admin/adviser-listings");
  revalidatePath("/grants/advisers");
  return { emailed };
}
