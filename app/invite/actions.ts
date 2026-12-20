"use server";

import { getCurrentUser, setActiveOrgCookie, setActiveProfileCookie } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashInviteToken, isInviteUsable, sameEmail } from "@/lib/client-invites";

const MESSAGES: Record<string, string> = {
  invite_not_usable: "This invite has expired, been cancelled or already been used. Ask your adviser for a new one.",
  same_organisation: "This invite was sent from your own account. Ask your client to open it.",
  profile_not_found: "The workspace in this invite no longer exists. Ask your adviser for a new invite.",
};

/** Accept an invite: the client's profile moves into the signed-in client's own account. */
export async function acceptClientInvite(token: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in first." };
  const db = getSupabaseAdmin();
  const { data: invite } = await db.from("ClientInvite").select("id, email, organisationId, invitedById, status, expiresAt").eq("tokenHash", hashInviteToken(String(token ?? ""))).maybeSingle();
  if (!invite || !isInviteUsable(invite)) return { error: MESSAGES.invite_not_usable };
  if (!sameEmail(user.email, invite.email)) return { error: `This invite was sent to ${invite.email}. Sign in with that email to accept it.` };

  const memberships = user.memberships as Array<{ organisationId?: string; role?: string }>;
  if (memberships.some((m) => m.organisationId === invite.organisationId)) return { error: MESSAGES.same_organisation };
  const own = memberships.find((m) => m.role === "OWNER") ?? memberships.find((m) => m.role === "ADMIN");
  if (!own?.organisationId) return { error: "We couldn't find your account's workspace. Please sign out and in again." };

  const { data, error } = await db.rpc("accept_client_invite", {
    p_invite_id: invite.id,
    p_client_org: own.organisationId,
    p_adviser_user: invite.invitedById,
  });
  if (error) {
    const code = Object.keys(MESSAGES).find((key) => error.message.includes(key));
    return { error: code ? MESSAGES[code] : "We couldn't accept the invite. Please try again." };
  }
  await setActiveOrgCookie(own.organisationId);
  const profileId = (data as { profileId?: string } | null)?.profileId;
  if (profileId) await setActiveProfileCookie(profileId);
  return { success: true, href: "/dashboard" };
}
