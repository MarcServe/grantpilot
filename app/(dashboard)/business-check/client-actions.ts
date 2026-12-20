"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg, setActiveOrgCookie } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { INVITE_DAYS, inviteEmail, inviteLink, newInviteToken, validInviteEmail } from "@/lib/client-invites";
import { canAct } from "@/lib/permissions";
import { loadPartnerBrand } from "@/lib/partner-branding";

type InviteForm = { profileId: string; email: string; adviserName: string; note?: string };

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com";
}

/** The client profile this account may invite someone to, or an error to show. */
async function loadClientProfile(profileId: string) {
  const { orgId, org, role } = await getActiveOrg();
  if (role === "ADVISER" || role === "VIEWER") return { error: "Only the account that holds this client can invite them." } as const;
  const { data: profile } = await getSupabaseAdmin()
    .from("BusinessProfile")
    .select("id, businessName, isClient")
    .eq("organisationId", orgId)
    .eq("id", profileId)
    .maybeSingle();
  if (!profile || (profile as { isClient?: boolean }).isClient !== true) return { error: "That client profile was not found." } as const;
  const brand = await loadPartnerBrand(orgId);
  return {
    orgId,
    orgName: String((org as { name?: string }).name ?? ""),
    profile: profile as { id: string; businessName: string },
    partnerName: brand.brandName,
    partnerLogoUrl: brand.brandLogoUrl,
  } as const;
}

function checkForm(form: InviteForm): string | null {
  if (!validInviteEmail(form.email ?? "")) return "Enter your client's email address.";
  const name = (form.adviserName ?? "").trim();
  if (name.length < 2 || name.length > 80) return "Enter your name as the client will know you.";
  if ((form.note ?? "").length > 500) return "Keep the note under 500 characters.";
  return null;
}

/** The email exactly as it will be sent, for the adviser to read before sending. */
export async function previewClientInvite(form: InviteForm) {
  const problem = checkForm(form);
  if (problem) return { error: problem };
  const loaded = await loadClientProfile(form.profileId);
  if ("error" in loaded) return { error: loaded.error };
  const email = inviteEmail({
    adviserName: form.adviserName.trim(),
    adviserOrganisation: loaded.orgName,
    businessName: loaded.profile.businessName,
    note: form.note?.trim() || null,
    link: inviteLink(appUrl(), "…"),
    partnerName: loaded.partnerName,
    partnerLogoUrl: loaded.partnerLogoUrl,
  });
  return { to: form.email.trim(), subject: email.subject, text: email.text };
}

/** Send the invite. Earlier pending invites for the same client stop working. */
export async function sendClientInvite(form: InviteForm) {
  const problem = checkForm(form);
  if (problem) return { error: problem };
  const loaded = await loadClientProfile(form.profileId);
  if ("error" in loaded) return { error: loaded.error };
  const { user } = await getActiveOrg();
  const db = getSupabaseAdmin();
  const { token, tokenHash } = newInviteToken();
  await db.from("ClientInvite").update({ status: "revoked" }).eq("profileId", loaded.profile.id).eq("status", "pending");
  const { data: invite, error } = await db
    .from("ClientInvite")
    .insert({
      profileId: loaded.profile.id,
      organisationId: loaded.orgId,
      invitedById: (user as { id?: string }).id ?? null,
      email: form.email.trim().toLowerCase(),
      adviserName: form.adviserName.trim(),
      note: form.note?.trim() || null,
      tokenHash,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(),
    })
    .select("id")
    .single();
  if (error || !invite) return { error: /ClientInvite/.test(error?.message ?? "") ? "Client invites are being switched on. Please try again shortly." : error?.message ?? "Could not create the invite." };

  const email = inviteEmail({
    adviserName: form.adviserName.trim(),
    adviserOrganisation: loaded.orgName,
    businessName: loaded.profile.businessName,
    note: form.note?.trim() || null,
    link: inviteLink(appUrl(), token),
    partnerName: loaded.partnerName,
    partnerLogoUrl: loaded.partnerLogoUrl,
  });
  const sent = await sendEmail(form.email.trim(), email.subject, email.html);
  if (!sent.success) {
    await db.from("ClientInvite").update({ status: "revoked" }).eq("id", invite.id);
    return { error: "The email could not be sent. Please check the address and try again." };
  }
  revalidatePath("/profile");
  return { success: true, sentTo: form.email.trim() };
}

export async function revokeClientInvite(inviteId: string) {
  const { orgId, role } = await getActiveOrg();
  if (role === "ADVISER" || role === "VIEWER") return { error: "Only the account that sent the invite can cancel it." };
  const { error } = await getSupabaseAdmin().from("ClientInvite").update({ status: "revoked" }).eq("id", inviteId).eq("organisationId", orgId).eq("status", "pending");
  if (error) return { error: error.message };
  revalidatePath("/profile");
  return { success: true };
}

/** Work in another workspace the user belongs to (their own, or a client's they advise). */
export async function switchWorkspace(organisationId: string) {
  const { user } = await getActiveOrg();
  const belongs = user.memberships.some((m) => String((m as { organisationId?: string }).organisationId) === organisationId);
  if (!belongs) return { error: "You don't have access to that workspace." };
  await setActiveOrgCookie(organisationId);
  revalidatePath("/", "layout");
  return { success: true };
}

/** The business owner removes an adviser from their workspace. */
export async function removeAdviser(memberId: string) {
  const { orgId, role } = await getActiveOrg();
  if (!canAct(role, "manage_people")) return { error: "Only the business owner can change who has access." };
  const { error } = await getSupabaseAdmin().from("OrganisationMember").delete().eq("id", memberId).eq("organisationId", orgId).eq("role", "ADVISER");
  if (error) return { error: error.message };
  revalidatePath("/settings");
  return { success: true };
}
