/**
 * The adviser's work queue: what needs doing across every client this week, most urgent first.
 * Item building is pure (tested in scripts/test-adviser-dashboard.ts); loading is separate.
 */
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadClientProfileList, type ClientLocation } from "@/lib/adviser-clients";
import { loadAdviserInbox } from "@/lib/adviser-requests";

export type QueueKind = "deadline" | "answers" | "review" | "documents" | "request" | "invite";

export type QueueItem = {
  /** Stable for a given piece of work, so a snooze can hide it until it changes. */
  key: string;
  kind: QueueKind;
  /** Lower is more urgent. */
  rank: number;
  urgent: boolean;
  /** Who it waits on: you, or the client (shown, not counted as yours). */
  waitingOn: "you" | "client";
  clientName: string;
  profileId: string | null;
  organisationId: string | null;
  location: ClientLocation | null;
  title: string;
  detail: string;
  due: string | null;
  /** Where Open goes, after switching to the client. */
  to: string;
};

export type QueueInputs = {
  profiles: Array<{ id: string; organisationId: string; location: ClientLocation; businessName: string | null }>;
  applications: Array<{ id: string; profileId: string; grantId: string; status: string; needs_input?: unknown }>;
  savedGrants: Array<{ profile_id: string; grant_id: string; status?: string | null }>;
  grants: Map<string, { name: string; deadline: string | null }>;
  neededDocuments: Array<{ id: string; profile_id: string; grant_id: string; title: string }>;
  invites: Array<{ profileId: string; email: string; createdAt: string; status: string }>;
  requests: Array<{ id: string; businessName: string; grantName: string | null; createdAt: string; expiresAt: string | null; status: string }>;
};

const DAY = 86_400_000;
const OPEN = new Set(["PENDING", "FILLING", "REVIEW_REQUIRED", "APPROVED"]);

function hasNeeds(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object") return Object.keys(value).length > 0;
  return Boolean(value);
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function buildWorkQueue(input: QueueInputs, now: number = Date.now()): QueueItem[] {
  const items: QueueItem[] = [];
  const profiles = new Map(input.profiles.map((p) => [p.id, p]));
  const client = (profileId: string) => {
    const p = profiles.get(profileId);
    return { clientName: p?.businessName?.trim() || "Your client", profileId, organisationId: p?.organisationId ?? null, location: p?.location ?? null };
  };
  const openByProfileGrant = new Set(input.applications.filter((a) => OPEN.has(a.status)).map((a) => `${a.profileId}:${a.grantId}`));

  // 1. Deadlines within 14 days, for open applications and grants saved but not dismissed.
  const deadlineSeen = new Set<string>();
  const deadline = (profileId: string, grantId: string, applying: boolean) => {
    const pair = `${profileId}:${grantId}`;
    if (deadlineSeen.has(pair) || !profiles.has(profileId)) return;
    const grant = input.grants.get(grantId);
    if (!grant?.deadline) return;
    const left = Math.ceil((Date.parse(grant.deadline) - now) / DAY);
    if (left < 0 || left > 14) return;
    deadlineSeen.add(pair);
    items.push({
      key: `deadline:${pair}:${grant.deadline.slice(0, 10)}`,
      kind: "deadline",
      rank: 100 + left,
      urgent: left <= 3,
      waitingOn: "you",
      ...client(profileId),
      title: `${grant.name} closes ${left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`}`,
      detail: applying ? "Application in progress" : "Saved, not started",
      due: grant.deadline,
      to: `/grants/${grantId}?from=clients`,
    });
  };
  for (const a of input.applications) if (OPEN.has(a.status)) deadline(a.profileId, a.grantId, true);
  for (const s of input.savedGrants) if (!["dismissed", "applied"].includes(String(s.status ?? ""))) deadline(s.profile_id, s.grant_id, false);

  for (const a of input.applications) {
    if (!profiles.has(a.profileId) || !OPEN.has(a.status)) continue;
    const grant = input.grants.get(a.grantId)?.name ?? "an application";
    const location = profiles.get(a.profileId)!.location;
    // 2. Missing answers: always the adviser's to chase.
    if (hasNeeds(a.needs_input)) {
      items.push({ key: `answers:${a.id}`, kind: "answers", rank: 200, urgent: false, waitingOn: "you", ...client(a.profileId), title: `Answers needed for ${grant}`, detail: "The form asked questions the profile doesn't answer", due: null, to: `/applications/${a.id}` });
      continue;
    }
    // 3. Ready for review: yours in your own account; the client's in their workspace.
    if (a.status === "REVIEW_REQUIRED") {
      const yours = location === "profile";
      items.push({ key: `review:${a.id}`, kind: "review", rank: yours ? 300 : 900, urgent: false, waitingOn: yours ? "you" : "client", ...client(a.profileId), title: `${grant} is ready for review`, detail: yours ? "Check the filled form before it goes further" : "Waiting for the client to review and submit", due: null, to: `/applications/${a.id}` });
    }
  }

  // 4. Documents a funder asks for, still needed, for grants being applied for.
  for (const d of input.neededDocuments) {
    if (!profiles.has(d.profile_id) || !openByProfileGrant.has(`${d.profile_id}:${d.grant_id}`)) continue;
    const grant = input.grants.get(d.grant_id)?.name ?? "a grant";
    items.push({ key: `documents:${d.id}`, kind: "documents", rank: 400, urgent: false, waitingOn: "you", ...client(d.profile_id), title: `${d.title} still needed`, detail: `For ${grant}`, due: null, to: `/grants/${d.grant_id}?from=clients#custom-documents-title` });
  }

  // 5. Requests from businesses, waiting for an answer.
  for (const r of input.requests) {
    if (r.status !== "pending") continue;
    const left = r.expiresAt ? Math.ceil((Date.parse(r.expiresAt) - now) / DAY) : null;
    items.push({ key: `request:${r.id}`, kind: "request", rank: 150 + (left ?? 7), urgent: left != null && left <= 2, waitingOn: "you", clientName: r.businessName, profileId: null, organisationId: null, location: null, title: `${r.businessName} asked for your help`, detail: r.grantName ? `With ${r.grantName}` : `Sent ${day(r.createdAt)}`, due: r.expiresAt, to: "/clients#requests" });
  }

  // 6. Invites a client hasn't accepted after 5 days.
  for (const i of input.invites) {
    if (i.status !== "pending" || !profiles.has(i.profileId) || now - Date.parse(i.createdAt) < 5 * DAY) continue;
    items.push({ key: `invite:${i.profileId}:${i.createdAt}`, kind: "invite", rank: 500, urgent: false, waitingOn: "you", ...client(i.profileId), title: "Invite not accepted yet", detail: `Sent to ${i.email} on ${day(i.createdAt)}: resend or cancel`, due: null, to: "/profile" });
  }

  return items.sort((a, b) => a.rank - b.rank || a.clientName.localeCompare(b.clientName));
}

/** Items that are the adviser's own to do (not waiting on the client). */
export function yourItems(items: QueueItem[]): QueueItem[] {
  return items.filter((item) => item.waitingOn === "you");
}

const chunk = <T,>(items: T[], size = 200) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));

export async function loadWorkQueue(organisationId: string, advisedOrganisationIds: string[], now: number = Date.now()): Promise<QueueItem[]> {
  const db = getSupabaseAdmin();
  const [profiles, inbox] = await Promise.all([loadClientProfileList(organisationId, advisedOrganisationIds), loadAdviserInbox(organisationId, now)]);
  const ids = profiles.map((p) => p.id);
  const all = async <T,>(run: (part: string[]) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    if (ids.length === 0) return [];
    const parts = await Promise.all(chunk(ids).map((part) => run(part)));
    return parts.flatMap((part) => ((part.error ? [] : part.data) ?? []) as T[]);
  };
  const [applications, savedGrants, neededDocuments, invites] = await Promise.all([
    all<QueueInputs["applications"][number]>((part) => db.from("Application").select("id, profileId, grantId, status, needs_input").in("profileId", part)),
    all<QueueInputs["savedGrants"][number]>((part) => db.from("SavedGrant").select("profile_id, grant_id, status").in("profile_id", part)),
    all<QueueInputs["neededDocuments"][number]>((part) => db.from("grant_custom_documents").select("id, profile_id, grant_id, title").in("profile_id", part).eq("status", "needed").is("document_id", null)),
    all<QueueInputs["invites"][number]>((part) => db.from("ClientInvite").select("profileId, email, createdAt, status").in("profileId", part).eq("status", "pending")),
  ]);
  const grantIds = [...new Set([...applications.map((a) => a.grantId), ...savedGrants.map((s) => s.grant_id), ...neededDocuments.map((d) => d.grant_id)])];
  const grants = new Map<string, { name: string; deadline: string | null }>();
  for (const part of chunk(grantIds)) {
    const { data } = await db.from("Grant").select("id, name, deadline").in("id", part);
    for (const g of (data ?? []) as Array<{ id: string; name: string; deadline: string | null }>) grants.set(g.id, { name: g.name, deadline: g.deadline });
  }
  return buildWorkQueue(
    {
      profiles,
      applications,
      savedGrants,
      grants,
      neededDocuments,
      invites,
      requests: inbox.requests.map((r) => ({ id: r.id, businessName: r.businessName, grantName: r.grantName, createdAt: r.createdAt, expiresAt: r.expiresAt, status: r.status })),
    },
    now,
  );
}
