"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { homeMembership } from "@/lib/account-type";
import { canAct } from "@/lib/permissions";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { teamSeatCheck } from "@/lib/plan-features";
import { INVITE_DAYS, inviteLink, newInviteToken, teamInviteEmail, validInviteEmail } from "@/lib/client-invites";

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com";

/** The adviser account the user runs (owner or admin), or why they can't manage its team. */
async function teamScope(action: "manage_team" | "assign_clients") {
  const { user } = await getActiveOrg();
  const home = homeMembership(user.memberships) as { organisationId?: string; role?: string; organisation?: { name?: string; type?: string } } | undefined;
  if (!home?.organisationId || String(home.organisation?.type ?? "").toUpperCase() !== "AGENCY") return { error: "Team access is for adviser, incubator and partner accounts." } as const;
  if (!canAct(home.role, action)) return { error: "Only the account owner or an admin can do this." } as const;
  return { orgId: String(home.organisationId), orgName: String(home.organisation?.name ?? "your team"), user } as const;
}

export async function inviteTeammate(email: string, role: "MEMBER" | "ADMIN", inviterName: string) {
  const scope = await teamScope("manage_team");
  if ("error" in scope) return { error: scope.error };
  if (!validInviteEmail(email ?? "")) return { error: "Enter your colleague's email address." };
  const name = String(inviterName ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Enter your name as your colleague knows you." };
  const db = getSupabaseAdmin();
  const address = email.trim().toLowerCase();
  const { data: already } = await db.from("OrganisationMember").select("id, User!inner(email)").eq("organisationId", scope.orgId).ilike("User.email", address).maybeSingle();
  if (already) return { error: "They're already in your team." };
  const [plan, { data: members }, { data: pending }] = await Promise.all([
    getOrganisationPlanKey(scope.orgId),
    db.from("OrganisationMember").select("role").eq("organisationId", scope.orgId),
    db.from("TeamInvite").select("email").eq("organisationId", scope.orgId).eq("status", "pending").gt("expiresAt", new Date().toISOString()),
  ]);
  const seats = teamSeatCheck(plan, members ?? [], pending ?? [], address);
  if (!seats.allowed) return { error: seats.message, upgrade: true };
  const { token, tokenHash } = newInviteToken();
  await db.from("TeamInvite").update({ status: "revoked" }).eq("organisationId", scope.orgId).ilike("email", address).eq("status", "pending");
  const { data: invite, error } = await db
    .from("TeamInvite")
    .insert({ organisationId: scope.orgId, invitedById: (scope.user as { id?: string }).id ?? null, email: address, role: role === "ADMIN" ? "ADMIN" : "MEMBER", tokenHash, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString() })
    .select("id")
    .single();
  if (error || !invite) return { error: /TeamInvite/.test(error?.message ?? "") ? "Team access is being switched on. Please try again shortly." : error?.message ?? "Could not create the invite." };
  const message = teamInviteEmail({ inviterName: name, organisationName: scope.orgName, role, link: `${appUrl().replace(/\/+$/, "")}/team-invite?token=${encodeURIComponent(token)}` });
  const sent = await sendEmail(address, message.subject, message.html);
  if (!sent.success) {
    await db.from("TeamInvite").update({ status: "revoked" }).eq("id", invite.id);
    return { error: "The email could not be sent. Please check the address and try again." };
  }
  revalidatePath("/settings");
  return { success: true };
}

export async function revokeTeamInvite(inviteId: string) {
  const scope = await teamScope("manage_team");
  if ("error" in scope) return { error: scope.error };
  const { error } = await getSupabaseAdmin().from("TeamInvite").update({ status: "revoked" }).eq("id", inviteId).eq("organisationId", scope.orgId).eq("status", "pending");
  if (error) return { error: error.message };
  revalidatePath("/settings");
  return { success: true };
}

export async function setTeamMemberRole(memberId: string, role: "MEMBER" | "ADMIN") {
  const scope = await teamScope("manage_team");
  if ("error" in scope) return { error: scope.error };
  const { data, error } = await getSupabaseAdmin()
    .from("OrganisationMember")
    .update({ role: role === "ADMIN" ? "ADMIN" : "MEMBER" })
    .eq("id", memberId)
    .eq("organisationId", scope.orgId)
    .in("role", ["MEMBER", "ADMIN"])
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "The owner's role can't be changed here." };
  revalidatePath("/settings");
  return { success: true };
}

export async function removeTeamMember(memberId: string) {
  const scope = await teamScope("manage_team");
  if ("error" in scope) return { error: scope.error };
  const db = getSupabaseAdmin();
  const { data: member } = await db.from("OrganisationMember").select("id, userId, role").eq("id", memberId).eq("organisationId", scope.orgId).maybeSingle();
  if (!member) return { error: "That person isn't in your team." };
  if (member.role === "OWNER") return { error: "The account owner can't be removed." };
  if (member.userId === (scope.user as { id?: string }).id) return { error: "You can't remove yourself. Ask another admin." };
  const { error } = await db.from("OrganisationMember").delete().eq("id", memberId).eq("organisationId", scope.orgId);
  if (error) return { error: error.message };
  // Their clients go back to unassigned.
  await db.from("adviser_clients").update({ assigned_user_id: null }).eq("adviser_org_id", scope.orgId).eq("assigned_user_id", member.userId);
  revalidatePath("/settings");
  revalidatePath("/clients");
  return { success: true };
}

/**
 * Assign a client to a colleague (or nobody). For a client with their own workspace, the colleague
 * also becomes an ADVISER there, so they can open it. Access isn't taken away on reassignment: the
 * client can remove an adviser in their Settings.
 */
export async function assignClient(profileId: string, userId: string | null) {
  const scope = await teamScope("assign_clients");
  if ("error" in scope) return { error: scope.error };
  const db = getSupabaseAdmin();
  const { data: profile } = await db.from("BusinessProfile").select("id, organisationId, isClient").eq("id", profileId).maybeSingle();
  if (!profile) return { error: "That client was not found." };
  const inOwnAccount = profile.organisationId === scope.orgId && profile.isClient === true;
  let advisedWorkspace = false;
  if (!inOwnAccount) {
    // A client's own workspace this team advises: at least one team member is its ADVISER.
    const { data: team } = await db.from("OrganisationMember").select("userId").eq("organisationId", scope.orgId);
    const teamIds = ((team ?? []) as Array<{ userId: string }>).map((m) => m.userId);
    const { data: advising } = teamIds.length
      ? await db.from("OrganisationMember").select("id").eq("organisationId", profile.organisationId).eq("role", "ADVISER").in("userId", teamIds).limit(1)
      : { data: [] };
    advisedWorkspace = Boolean(advising?.length);
  }
  if (!inOwnAccount && !advisedWorkspace) return { error: "That isn't one of your team's clients." };
  if (userId) {
    const { data: colleague } = await db.from("OrganisationMember").select("id").eq("organisationId", scope.orgId).eq("userId", userId).maybeSingle();
    if (!colleague) return { error: "Pick someone in your team." };
  }
  const { error } = await db
    .from("adviser_clients")
    .upsert({ adviser_org_id: scope.orgId, profile_id: profileId, assigned_user_id: userId, updated_at: new Date().toISOString() }, { onConflict: "adviser_org_id,profile_id" });
  if (error) return { error: /assigned_user_id/.test(error.message) ? "Team access is being switched on. Please try again shortly." : error.message };
  if (userId && advisedWorkspace) {
    await db
      .from("OrganisationMember")
      .upsert({ id: `member-${userId}-${profile.organisationId}`, userId, organisationId: profile.organisationId, role: "ADVISER" }, { onConflict: "userId,organisationId", ignoreDuplicates: true });
  }
  revalidatePath("/clients");
  return { success: true };
}
