/** An adviser account's team: members (with email) and pending invites. */
import { getSupabaseAdmin } from "@/lib/supabase";

export type TeamMember = { id: string; userId: string; email: string; role: string };
export type TeamInviteRow = { id: string; email: string; role: string; createdAt: string; expiresAt: string };

export async function loadTeam(organisationId: string): Promise<{ supported: boolean; members: TeamMember[]; invites: TeamInviteRow[] }> {
  const db = getSupabaseAdmin();
  const [{ data: members }, invites] = await Promise.all([
    db.from("OrganisationMember").select("id, userId, role, User(email)").eq("organisationId", organisationId).neq("role", "ADVISER"),
    db.from("TeamInvite").select("id, email, role, createdAt, expiresAt").eq("organisationId", organisationId).eq("status", "pending").order("createdAt", { ascending: false }),
  ]);
  const order: Record<string, number> = { OWNER: 0, ADMIN: 1, MEMBER: 2, VIEWER: 3 };
  return {
    supported: !invites.error,
    members: ((members ?? []) as Array<{ id: string; userId: string; role: string; User?: { email?: string } | { email?: string }[] | null }>)
      .map((m) => ({ id: m.id, userId: m.userId, role: m.role, email: (Array.isArray(m.User) ? m.User[0]?.email : m.User?.email) ?? "A colleague" }))
      .sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.email.localeCompare(b.email)),
    invites: invites.error ? [] : ((invites.data ?? []) as TeamInviteRow[]),
  };
}

/** A short display name for a colleague: the part of their email before the @. */
export function colleagueName(email: string): string {
  const local = String(email ?? "").split("@")[0] ?? "";
  return local.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim() || email;
}
