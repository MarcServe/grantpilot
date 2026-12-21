"use server";

import { getCurrentUser, setActiveOrgCookie } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashInviteToken, isInviteUsable, sameEmail } from "@/lib/client-invites";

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
    const { error } = await db.from("OrganisationMember").insert({ id: `member-${userId}-${invite.organisationId}`, userId, organisationId: invite.organisationId, role: invite.role === "ADMIN" ? "ADMIN" : "MEMBER" });
    if (error && !/duplicate|unique/i.test(error.message)) return { error: "We couldn't add you to the team. Please try again." };
  }
  await db.from("TeamInvite").update({ status: "accepted", acceptedAt: new Date().toISOString() }).eq("id", invite.id);
  await setActiveOrgCookie(invite.organisationId);
  return { success: true, href: "/clients" };
}
