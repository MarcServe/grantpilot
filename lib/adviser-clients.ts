/**
 * The adviser's client list: every client profile kept in the adviser's account and every client
 * workspace they were invited into, with what needs doing next. Pure row building is separate from
 * loading, so the rules can be tested without a database.
 */
import { getSupabaseAdmin } from "@/lib/supabase";

export type ClientLocation = "profile" | "workspace";
export type WaitingOn = "you" | "client" | null;

export type ClientRow = {
  profileId: string;
  /** The colleague the client is assigned to (a User id), in a team account. */
  assignedUserId?: string | null;
  /** The organisation the client's profile lives in: the adviser's own, or the client's workspace. */
  organisationId: string;
  location: ClientLocation;
  name: string;
  companyNumber: string | null;
  cohort: string | null;
  notes: string | null;
  strongMatches: number;
  withinReach: number;
  nextDeadline: string | null;
  applications: { inProgress: number; awaitingReview: number; submitted: number };
  waitingOn: WaitingOn;
  documents: { ready: number; total: number };
  risks: { red: number; amber: number } | null;
  invite: { status: "none" | "invited" | "joined"; sentAt: string | null; email: string | null };
  lastActivity: string | null;
};

export type ClientInputs = {
  profiles: Array<{ id: string; organisationId: string; location: ClientLocation; businessName: string | null; registrationNumber: string | null; businessCheckSummary?: unknown; updatedAt?: string | null }>;
  assessments: Array<{ profile_id: string; score: number }>;
  applications: Array<{ profileId: string; status: string; needs_input?: unknown; grantId: string; updatedAt?: string | null }>;
  savedGrants: Array<{ profile_id: string; grant_id: string; status?: string | null }>;
  grantDeadlines: Map<string, string | null>;
  customDocuments: Array<{ profile_id: string; status: string; document_id: string | null }>;
  invites: Array<{ profileId: string; status: string; email: string; createdAt: string }>;
  cohorts: Map<string, { cohort: string | null; notes: string | null; assignedUserId?: string | null }>;
  /** Red and amber counts from each profile's latest business check. */
  checkRisks: Map<string, { red: number; amber: number }>;
  now?: Date;
};

const OPEN = new Set(["PENDING", "FILLING", "REVIEW_REQUIRED", "APPROVED"]);

function hasNeeds(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object") return Object.keys(value).length > 0;
  return Boolean(value);
}

/**
 * Who the next step waits on. In the adviser's own account the client hasn't joined, so every
 * decision is the adviser's. In the client's workspace, a review or approval is the client's;
 * missing answers are the adviser's to chase.
 */
export function waitingOn(location: ClientLocation, applications: Array<{ status: string; needs_input?: unknown }>): WaitingOn {
  const open = applications.filter((app) => OPEN.has(app.status));
  if (open.length === 0) return null;
  if (location === "profile") return "you";
  if (open.some((app) => hasNeeds(app.needs_input) || app.status === "PENDING" || app.status === "FILLING")) return "you";
  if (open.some((app) => app.status === "REVIEW_REQUIRED" || app.status === "APPROVED")) return "client";
  return null;
}

export function buildClientRows(input: ClientInputs): ClientRow[] {
  const now = (input.now ?? new Date()).getTime();
  const by = <T, K extends keyof T>(rows: T[], key: K) => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const id = String(row[key]);
      map.set(id, [...(map.get(id) ?? []), row]);
    }
    return map;
  };
  const assessments = by(input.assessments, "profile_id");
  const applications = by(input.applications, "profileId");
  const saved = by(input.savedGrants, "profile_id");
  const documents = by(input.customDocuments, "profile_id");
  const invites = by(input.invites, "profileId");

  return input.profiles.map((profile) => {
    const scores = (assessments.get(profile.id) ?? []).map((row) => Number(row.score));
    const apps = applications.get(profile.id) ?? [];
    const open = apps.filter((app) => OPEN.has(app.status));
    // The soonest future deadline among open applications and grants saved but not dismissed.
    const grantIds = new Set([
      ...open.map((app) => app.grantId),
      ...(saved.get(profile.id) ?? []).filter((row) => !["dismissed", "applied"].includes(String(row.status ?? ""))).map((row) => row.grant_id),
    ]);
    const deadlines = [...grantIds]
      .map((id) => input.grantDeadlines.get(id))
      .filter((value): value is string => Boolean(value) && Date.parse(String(value)) >= now - 86_400_000)
      .sort((a, b) => Date.parse(a) - Date.parse(b));
    const docs = documents.get(profile.id) ?? [];
    const latestInvite = [...(invites.get(profile.id) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const invite: ClientRow["invite"] =
      profile.location === "workspace"
        ? { status: "joined", sentAt: latestInvite?.createdAt ?? null, email: latestInvite?.email ?? null }
        : latestInvite?.status === "pending"
          ? { status: "invited", sentAt: latestInvite.createdAt, email: latestInvite.email }
          : { status: "none", sentAt: null, email: null };
    const activity = [profile.updatedAt, ...apps.map((app) => app.updatedAt)].filter((value): value is string => Boolean(value)).sort().pop() ?? null;
    const meta = input.cohorts.get(profile.id);
    return {
      profileId: profile.id,
      organisationId: profile.organisationId,
      location: profile.location,
      name: profile.businessName?.trim() || "Unnamed client",
      companyNumber: profile.registrationNumber?.trim() || null,
      cohort: meta?.cohort ?? null,
      notes: meta?.notes ?? null,
      assignedUserId: meta?.assignedUserId ?? null,
      strongMatches: scores.filter((score) => score >= 80).length,
      withinReach: scores.filter((score) => score >= 50 && score < 80).length,
      nextDeadline: deadlines[0] ?? null,
      applications: {
        inProgress: apps.filter((app) => app.status === "PENDING" || app.status === "FILLING").length,
        awaitingReview: apps.filter((app) => app.status === "REVIEW_REQUIRED" || app.status === "APPROVED").length,
        submitted: apps.filter((app) => app.status === "SUBMITTED").length,
      },
      waitingOn: waitingOn(profile.location, apps),
      documents: { ready: docs.filter((doc) => doc.status === "have" || doc.document_id).length, total: docs.length },
      risks: input.checkRisks.get(profile.id) ?? null,
      invite,
      lastActivity: activity,
    };
  });
}

/** Sort for the table: soonest deadline first (none last), then name. */
export function sortClients(rows: ClientRow[], order: "deadline" | "name" | "matches" = "deadline"): ClientRow[] {
  const copy = [...rows];
  if (order === "name") return copy.sort((a, b) => a.name.localeCompare(b.name));
  if (order === "matches") return copy.sort((a, b) => b.strongMatches - a.strongMatches || b.withinReach - a.withinReach || a.name.localeCompare(b.name));
  return copy.sort((a, b) => (a.nextDeadline ? Date.parse(a.nextDeadline) : Infinity) - (b.nextDeadline ? Date.parse(b.nextDeadline) : Infinity) || a.name.localeCompare(b.name));
}

/** A cohort name as saved: single-spaced, at most 60 characters; null when empty. */
export function cleanCohort(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 60) : null;
}

/** One CSV cell, quoted, and safe from spreadsheet formulas (=, +, -, @ at the start). */
export function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function clientsCsv(rows: ClientRow[]): string {
  const header = ["Client", "Company number", "Cohort", "Where", "Strong matches", "Within reach", "Next deadline", "In progress", "Awaiting review", "Submitted", "Waiting on", "Documents ready", "Risks", "To check", "Invite", "Last activity"];
  const lines = rows.map((row) =>
    [
      row.name,
      row.companyNumber,
      row.cohort,
      row.location === "workspace" ? "Their workspace" : "Your client profile",
      row.strongMatches,
      row.withinReach,
      row.nextDeadline?.slice(0, 10) ?? "",
      row.applications.inProgress,
      row.applications.awaitingReview,
      row.applications.submitted,
      row.waitingOn ?? "",
      `${row.documents.ready}/${row.documents.total}`,
      row.risks?.red ?? "",
      row.risks?.amber ?? "",
      row.invite.status,
      row.lastActivity?.slice(0, 10) ?? "",
    ].map(csvCell).join(","),
  );
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}

const chunk = <T,>(items: T[], size = 200) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));

export type ClientProfileRow = {
  id: string;
  organisationId: string;
  location: ClientLocation;
  businessName: string | null;
  registrationNumber: string | null;
  businessCheckSummary?: unknown;
  businessCheckId?: string | null;
  updatedAt?: string | null;
  isClient?: boolean;
};

/**
 * Every client of an adviser account: client profiles kept in the account, and the first business
 * profile of each client workspace the user advises.
 */
export async function loadClientProfileList(organisationId: string, advisedOrganisationIds: string[]): Promise<ClientProfileRow[]> {
  const db = getSupabaseAdmin();
  const columns = "id, organisationId, businessName, registrationNumber, businessCheckSummary, businessCheckId, updatedAt, isClient, createdAt";
  const own = await db.from("BusinessProfile").select(columns).eq("organisationId", organisationId).eq("isClient", true);
  const advised = advisedOrganisationIds.length
    ? await db.from("BusinessProfile").select(columns).in("organisationId", advisedOrganisationIds).order("createdAt", { ascending: true })
    : { data: [] as unknown[], error: null };
  type P = Omit<ClientProfileRow, "location">;
  const firstPerOrg = new Map<string, P>();
  for (const row of (advised.data ?? []) as P[]) if (!row.isClient && !firstPerOrg.has(row.organisationId)) firstPerOrg.set(row.organisationId, row);
  return [
    ...((own.data ?? []) as P[]).map((row) => ({ ...row, location: "profile" as const })),
    ...[...firstPerOrg.values()].map((row) => ({ ...row, location: "workspace" as const })),
  ];
}

/** Load every client of an adviser account, as table rows. Tables added later are optional. */
export async function loadAdviserClients(organisationId: string, advisedOrganisationIds: string[]): Promise<ClientRow[]> {
  const db = getSupabaseAdmin();
  type P = ClientProfileRow;
  const profiles: ClientInputs["profiles"] = await loadClientProfileList(organisationId, advisedOrganisationIds);
  const ids = profiles.map((profile) => profile.id);
  if (ids.length === 0) return [];

  const all = async <T,>(run: (part: string[]) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const parts = await Promise.all(chunk(ids).map((part) => run(part)));
    return parts.flatMap((part) => ((part.error ? [] : part.data) ?? []) as T[]);
  };
  const [assessments, applications, savedGrants, customDocuments, invites, cohortRows, checks] = await Promise.all([
    all<ClientInputs["assessments"][number]>((part) => db.from("EligibilityAssessment").select("profile_id, score").in("profile_id", part)),
    all<ClientInputs["applications"][number]>((part) => db.from("Application").select("profileId, status, needs_input, grantId, updatedAt").in("profileId", part)),
    all<ClientInputs["savedGrants"][number]>((part) => db.from("SavedGrant").select("profile_id, grant_id, status").in("profile_id", part)),
    all<ClientInputs["customDocuments"][number]>((part) => db.from("grant_custom_documents").select("profile_id, status, document_id").in("profile_id", part)),
    all<ClientInputs["invites"][number]>((part) => db.from("ClientInvite").select("profileId, status, email, createdAt").in("profileId", part)),
    loadClientNotes(organisationId, ids),
    all<{ profileId: string; facts: Array<{ rating?: string }>; createdAt: string }>((part) => db.from("BusinessCheck").select("profileId, facts, createdAt").in("profileId", part).order("createdAt", { ascending: false })),
  ]);
  const grantIds = [...new Set([...applications.map((app) => app.grantId), ...savedGrants.map((row) => row.grant_id)])];
  const grantDeadlines = new Map<string, string | null>();
  for (const part of chunk(grantIds)) {
    const { data } = await db.from("Grant").select("id, deadline").in("id", part);
    for (const grant of (data ?? []) as Array<{ id: string; deadline: string | null }>) grantDeadlines.set(grant.id, grant.deadline);
  }
  // A client profile made from an adviser's check points at that check (businessCheckId); the
  // check itself isn't tied to the profile, so read those too.
  const byCheckId = new Map<string, string>();
  for (const profile of profiles as Array<P & { location: string }>) if (profile.businessCheckId) byCheckId.set(profile.businessCheckId, profile.id);
  if (byCheckId.size) {
    const { data } = await db.from("BusinessCheck").select("id, facts, createdAt").in("id", [...byCheckId.keys()]);
    for (const row of (data ?? []) as Array<{ id: string; facts: Array<{ rating?: string }>; createdAt: string }>) {
      checks.push({ profileId: byCheckId.get(row.id)!, facts: row.facts, createdAt: row.createdAt });
    }
    checks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const checkRisks = new Map<string, { red: number; amber: number }>();
  for (const check of checks) {
    if (checkRisks.has(check.profileId)) continue;
    const facts = Array.isArray(check.facts) ? check.facts : [];
    checkRisks.set(check.profileId, { red: facts.filter((fact) => fact.rating === "red").length, amber: facts.filter((fact) => fact.rating === "amber").length });
  }
  return buildClientRows({
    profiles,
    assessments,
    applications,
    savedGrants,
    grantDeadlines,
    customDocuments,
    invites,
    cohorts: new Map(cohortRows.map((row) => [row.profile_id, { cohort: row.cohort, notes: row.notes, assignedUserId: row.assigned_user_id ?? null }])),
    checkRisks,
  });
}

/** Clients with a deadline within `days`, counted from `now`. */
export function deadlinesWithin(rows: ClientRow[], days: number, now: number = Date.now()): number {
  return rows.filter((row) => row.nextDeadline && Date.parse(row.nextDeadline) >= now - 86_400_000 && Date.parse(row.nextDeadline) - now <= days * 86_400_000).length;
}

/** The time a page is drawn, for day counts. */
export function pageNow(): number {
  return Date.now();
}

/**
 * The adviser's cohort, note and assigned colleague for each client. Before migration 085 adds
 * assigned_user_id, it reads cohort and note alone.
 */
export async function loadClientNotes(organisationId: string, profileIds: string[]): Promise<Array<{ profile_id: string; cohort: string | null; notes: string | null; assigned_user_id?: string | null }>> {
  const db = getSupabaseAdmin();
  const out: Array<{ profile_id: string; cohort: string | null; notes: string | null; assigned_user_id?: string | null }> = [];
  for (let i = 0; i < profileIds.length; i += 200) {
    const part = profileIds.slice(i, i + 200);
    const withAssignee = await db.from("adviser_clients").select("profile_id, cohort, notes, assigned_user_id").eq("adviser_org_id", organisationId).in("profile_id", part);
    if (!withAssignee.error) {
      out.push(...((withAssignee.data ?? []) as typeof out));
      continue;
    }
    if (!/assigned_user_id/.test(withAssignee.error.message)) continue;
    const plain = await db.from("adviser_clients").select("profile_id, cohort, notes").eq("adviser_org_id", organisationId).in("profile_id", part);
    if (!plain.error) out.push(...((plain.data ?? []) as typeof out));
  }
  return out;
}
