/**
 * Grant → clients: which of an adviser's clients fit one grant, and starting draft applications
 * for several at once. The rules are pure (tested); loading is separate.
 */
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadClientProfileList, type ClientLocation } from "@/lib/adviser-clients";

export type FitBand = "strong" | "within_reach" | "weak";
export const bandFor = (score: number): FitBand => (score >= 80 ? "strong" : score >= 50 ? "within_reach" : "weak");

export type GrantClient = {
  profileId: string;
  organisationId: string;
  location: ClientLocation;
  name: string;
  score: number | null;
  band: FitBand | null;
  applicationId: string | null;
};

export function mergeClientsForGrant(
  profiles: Array<{ id: string; organisationId: string; location: ClientLocation; businessName: string | null }>,
  scores: Array<{ profile_id: string; score: number }>,
  applications: Array<{ id: string; profileId: string }>,
): GrantClient[] {
  const scoreBy = new Map(scores.map((s) => [s.profile_id, Number(s.score)]));
  const appBy = new Map(applications.map((a) => [a.profileId, a.id]));
  return profiles
    .map((p) => {
      const score = scoreBy.has(p.id) ? scoreBy.get(p.id)! : null;
      return { profileId: p.id, organisationId: p.organisationId, location: p.location, name: p.businessName?.trim() || "Unnamed client", score, band: score == null ? null : bandFor(score), applicationId: appBy.get(p.id) ?? null };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
}

export const MAX_BULK_START = 20;

/** Which of the chosen clients to start: only this adviser's clients, none that already applied, at most 20. */
export function planBulkStart(chosen: string[], clients: GrantClient[]): { start: GrantClient[]; alreadyApplied: GrantClient[]; notYours: string[]; overLimit: number } {
  const byId = new Map(clients.map((c) => [c.profileId, c]));
  const unique = [...new Set(chosen)];
  const notYours = unique.filter((id) => !byId.has(id));
  const mine = unique.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
  const alreadyApplied = mine.filter((c) => c.applicationId);
  const eligible = mine.filter((c) => !c.applicationId);
  return { start: eligible.slice(0, MAX_BULK_START), alreadyApplied, notYours, overLimit: Math.max(0, eligible.length - MAX_BULK_START) };
}

export async function clientsForGrant(grantId: string, organisationId: string, advisedOrganisationIds: string[]): Promise<GrantClient[]> {
  const profiles = await loadClientProfileList(organisationId, advisedOrganisationIds);
  if (profiles.length === 0) return [];
  const ids = profiles.map((p) => p.id);
  const db = getSupabaseAdmin();
  const [{ data: scores }, { data: applications }] = await Promise.all([
    db.from("EligibilityAssessment").select("profile_id, score").eq("grant_id", grantId).in("profile_id", ids),
    db.from("Application").select("id, profileId").eq("grantId", grantId).in("profileId", ids),
  ]);
  return mergeClientsForGrant(profiles, (scores ?? []) as Array<{ profile_id: string; score: number }>, (applications ?? []) as Array<{ id: string; profileId: string }>);
}

export type NewGrantForClients = { grantId: string; name: string; deadline: string | null; createdAt: string; clientCount: number; bestScore: number };

/** Grants added in the last 14 days that at least one client scores 70 or more on. */
export async function newGrantsForClients(organisationId: string, advisedOrganisationIds: string[], now: number = Date.now()): Promise<NewGrantForClients[]> {
  const profiles = await loadClientProfileList(organisationId, advisedOrganisationIds);
  if (profiles.length === 0) return [];
  const db = getSupabaseAdmin();
  const { data: scores } = await db.from("EligibilityAssessment").select("grant_id, profile_id, score").in("profile_id", profiles.map((p) => p.id)).gte("score", 70);
  const byGrant = new Map<string, { clients: Set<string>; best: number }>();
  for (const s of (scores ?? []) as Array<{ grant_id: string; profile_id: string; score: number }>) {
    const entry = byGrant.get(s.grant_id) ?? { clients: new Set<string>(), best: 0 };
    entry.clients.add(s.profile_id);
    entry.best = Math.max(entry.best, Number(s.score));
    byGrant.set(s.grant_id, entry);
  }
  if (byGrant.size === 0) return [];
  const since = new Date(now - 14 * 86_400_000).toISOString();
  const grantIds = [...byGrant.keys()];
  const found: Array<{ id: string; name: string; deadline: string | null; createdAt: string }> = [];
  for (let i = 0; i < grantIds.length; i += 200) {
    const { data } = await db.from("Grant").select("id, name, deadline, createdAt").in("id", grantIds.slice(i, i + 200)).gte("createdAt", since);
    found.push(...((data ?? []) as typeof found));
  }
  return found
    .filter((g) => !g.deadline || Date.parse(g.deadline) >= now)
    .map((g) => ({ grantId: g.id, name: g.name, deadline: g.deadline, createdAt: g.createdAt, clientCount: byGrant.get(g.id)!.clients.size, bestScore: byGrant.get(g.id)!.best }))
    .sort((a, b) => b.clientCount - a.clientCount || b.bestScore - a.bestScore)
    .slice(0, 6);
}
