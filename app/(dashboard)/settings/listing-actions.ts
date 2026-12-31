"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { canAct } from "@/lib/permissions";
import { cleanListing, loadOwnListing, statusAfterSave, type ListingInput } from "@/lib/adviser-listing";

/** An adviser saves its listing. New and rejected listings go to GrantsCopilot for approval. */
export async function saveAdviserListing(input: ListingInput): Promise<{ error?: string; status?: string }> {
  const { orgId, org, role } = await getActiveOrg();
  if (!canAct(role, "manage_people")) return { error: "Only the account owner or an admin can change the listing." };
  if (String((org as { type?: string }).type ?? "").toUpperCase() !== "AGENCY") return { error: "Only adviser, incubator and partner accounts can be listed." };
  const current = await loadOwnListing(orgId);
  if (!current.supported) return { error: "Adviser listings are being switched on. Please try again shortly." };
  const cleaned = cleanListing(input);
  if ("error" in cleaned) return { error: cleaned.error };
  const status = statusAfterSave(current.status);
  const { error } = await getSupabaseAdmin()
    .from("Organisation")
    .update({
      adviserSpecialisms: cleaned.listing.specialisms,
      adviserRegions: cleaned.listing.regions,
      adviserBio: cleaned.listing.bio,
      adviserAcceptingClients: cleaned.listing.acceptingClients,
      adviserListingStatus: status,
      // Saved only once migration 086 has added the column.
      ...(current.bookingSupported ? { adviserBookingUrl: cleaned.listing.bookingUrl } : {}),
    })
    .eq("id", orgId);
  if (error) return { error: "Could not save your listing. Please try again." };
  revalidatePath("/settings");
  revalidatePath("/grants/advisers");
  return { status };
}
