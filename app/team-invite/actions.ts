"use server";

import { getCurrentUser, setActiveOrgCookie } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashInviteToken, isInviteUsable, sameEmail } from "@/lib/client-invites";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { teamSeatCheck } from "@/lib/plan-features";

/** Join an adviser account's team from an invite: the signed-in email must be the invited one. */
export async function acceptTeamInvite(token: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in first." };
  const db = getSupabaseAdmin();
  const { data: invite } = await db.from("TeamInvite").select("id, email, organisationId, role, status, expiresAt").eq("tokenHash", hashInviteToken(String(token ?? ""))).maybeSingle();
  if (!invite || !isInviteUsable(invite)) return { error: "This invite has expired, been cancelled or already been used. Ask for a new one." };
  if (!sameEmail(user.email, invite.email)) return { error: `This invite was sent to ${invite.email}. Sign in with that email to accept it.` };
  const userId = String((user as { id?: string }).id ?? "");
  const already = (user.memberships as Array<{ organisationId?: string }>).some((m) => m.organisationId === invite.organisationId);
  if (!already) {
    // The plan may have changed since the invite went out: this invite's own seat doesn't count.
    const [plan, { data: members }, { data: pending }] = await Promise.all([
      getOrganisationPlanKey(invite.organisationId),
      db.from("OrganisationMember").select("role").eq("organisationId", invite.organisationId),
      db.from("TeamInvite").select("email").eq("organisationId", invite.organisationId).eq("status", "pending").neq("id", invite.id).gt("expiresAt", new Date().toISOString()),
    ]);
    if (!teamSeatCheck(plan, members ?? [], pending ?? []).allowed) {
      return { error: "This team has no free seats on its plan right now. Ask the person who invited you to upgrade or free a seat." };
    }
    const { error } = await db.from("OrganisationMember").insert({ id: `member-${userId}-${invite.organisationId}`, userId, organisationId: invite.organisationId, role: invite.role === "ADMIN" ? "ADMIN" : "MEMBER" });
    if (error && !/duplicate|unique/i.test(error.message)) return { error: "We couldn't add you to the team. Please try again." };
  }
  await db.from("TeamInvite").update({ status: "accepted", acceptedAt: new Date().toISOString() }).eq("id", invite.id);
  await setActiveOrgCookie(invite.organisationId);
  return { success: true, href: "/clients" };
}
