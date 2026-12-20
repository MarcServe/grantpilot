"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import {
  advisingOrganisationIds,
  cleanRequestMessage,
  contactEmails,
  displayName,
  isRequestOpen,
  newRequestEmail,
  requestExpiry,
  requestProblem,
  requestsTableMissing,
} from "@/lib/adviser-requests";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com";
}

/** The business's own profile: never a client profile it keeps for someone else. */
function ownProfile(org: unknown): { id: string; businessName: string } | null {
  const profiles = ((org as { profiles?: Array<{ id?: string; businessName?: string | null; isClient?: boolean }> }).profiles ?? []).filter((p) => p.id && p.isClient !== true);
  const profile = profiles[0];
  return profile?.id ? { id: profile.id, businessName: String(profile.businessName ?? "").trim() } : null;
}

/** A business asks a listed adviser for help, optionally about one grant. */
export async function requestAdviser(input: { adviserOrganisationId: string; grantId?: string | null; message: string }): Promise<{ error?: string; success?: boolean }> {
  const { orgId, org, role, user } = await getActiveOrg();
  const db = getSupabaseAdmin();
  const cleaned = cleanRequestMessage(input.message);
  if ("error" in cleaned) return { error: cleaned.error };

  const { data: open, error: openError } = await db.from("AdviserRequest").select("adviserOrganisationId, status, expiresAt").eq("organisationId", orgId).eq("status", "pending");
  if (openError) return { error: requestsTableMissing(openError) ? "Asking an adviser is being switched on. Please try again shortly." : "Could not send your request. Please try again." };
  const openRows = ((open ?? []) as Array<{ adviserOrganisationId: string; status: string; expiresAt: string }>).filter((r) => isRequestOpen(r));

  const { data: adviser } = await db
    .from("Organisation")
    .select("id, name, brandName, type, adviserListingStatus, adviserAcceptingClients")
    .eq("id", String(input.adviserOrganisationId ?? ""))
    .maybeSingle();
  const adviserRow = adviser as { id: string; name?: string; brandName?: string; type?: string; adviserListingStatus?: string; adviserAcceptingClients?: boolean } | null;
  const profile = ownProfile(org);
  const advising = adviserRow ? await advisingOrganisationIds(orgId) : new Set<string>();

  const problem = requestProblem({
    role,
    businessIsAdviserAccount: String((org as { type?: string }).type ?? "").toUpperCase() === "AGENCY",
    hasProfile: Boolean(profile?.businessName),
    sameOrganisation: adviserRow?.id === orgId,
    adviserListed: Boolean(adviserRow && adviserRow.type === "AGENCY" && adviserRow.adviserListingStatus === "approved" && adviserRow.adviserAcceptingClients !== false),
    alreadyAdvising: Boolean(adviserRow && advising.has(adviserRow.id)),
    openWithThisAdviser: openRows.some((r) => r.adviserOrganisationId === adviserRow?.id),
    openCount: openRows.length,
  });
  if (problem) return { error: problem };
  if (!adviserRow || !profile) return { error: "Could not send your request. Please try again." };

  let grant: { id: string; name: string } | null = null;
  if (input.grantId) {
    const { data } = await db.from("Grant").select("id, name").eq("id", input.grantId).maybeSingle();
    grant = (data as { id: string; name: string } | null) ?? null;
  }

  // A pending request past its 7 days still holds the one-open-request slot until the job closes it.
  await db
    .from("AdviserRequest")
    .update({ status: "expired" })
    .eq("organisationId", orgId)
    .eq("adviserOrganisationId", adviserRow.id)
    .eq("status", "pending")
    .lte("expiresAt", new Date().toISOString());

  const { error } = await db.from("AdviserRequest").insert({
    organisationId: orgId,
    profileId: profile.id,
    adviserOrganisationId: adviserRow.id,
    grantId: grant?.id ?? null,
    requestedById: (user as { id?: string }).id ?? null,
    message: cleaned.message,
    expiresAt: requestExpiry(),
  });
  if (error) return { error: error.code === "23505" ? "You’ve already asked this adviser. They have 7 days to reply." : "Could not send your request. Please try again." };

  const email = newRequestEmail({ businessName: profile.businessName, adviserName: displayName(adviserRow), grantName: grant?.name, message: cleaned.message, appUrl: appUrl() });
  for (const to of await contactEmails(adviserRow.id, ["OWNER", "ADMIN", "MEMBER"])) {
    await sendEmail(to, email.subject, email.html).catch(() => undefined);
  }
  revalidatePath("/grants/advisers");
  return { success: true };
}

/** The business takes back a request the adviser hasn't answered. */
export async function withdrawAdviserRequest(requestId: string): Promise<{ error?: string; success?: boolean }> {
  const { orgId, role } = await getActiveOrg();
  if (!["OWNER", "ADMIN"].includes(String(role).toUpperCase())) return { error: "Only the business owner or an admin can withdraw a request." };
  const { data, error } = await getSupabaseAdmin()
    .from("AdviserRequest")
    .update({ status: "withdrawn" })
    .eq("id", requestId)
    .eq("organisationId", orgId)
    .eq("status", "pending")
    .select("id");
  if (error) return { error: "Could not withdraw the request. Please try again." };
  if (!data?.length) return { error: "That request has already been answered or closed." };
  revalidatePath("/grants/advisers");
  return { success: true };
}
