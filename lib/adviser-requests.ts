import { getSupabaseAdmin } from "@/lib/supabase";
import { cleanBrandName, safeLogoUrl } from "@/lib/partner-branding";
import { sendEmail } from "@/lib/email";
import { dueForReminder, dueToExpire, newRequestEmail, requestOutcomeEmail, shownStatus, type RequestStatus } from "@/lib/adviser-request-rules";

export * from "@/lib/adviser-request-rules";

/** Loading adviser requests for the business and the adviser. */

type DbError = { code?: string; message?: string } | null | undefined;

/** True when migration 084 hasn't run yet: the table isn't there. */
export function requestsTableMissing(error: DbError): boolean {
  if (!error) return false;
  return ["42P01", "PGRST205"].includes(error.code ?? "") || /AdviserRequest/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
}

export function displayName(org: { brandName?: string | null; name?: string | null } | null | undefined, fallback = "An adviser"): string {
  return cleanBrandName(org?.brandName) ?? cleanBrandName(org?.name) ?? fallback;
}

/** Emails of an organisation's people in the given roles, for notifications. */
export async function contactEmails(organisationId: string, roles: string[] = ["OWNER", "ADMIN"]): Promise<string[]> {
  const { data } = await getSupabaseAdmin().from("OrganisationMember").select("User(email)").eq("organisationId", organisationId).in("role", roles);
  return [
    ...new Set(
      ((data ?? []) as Array<{ User?: { email?: string } | { email?: string }[] | null }>)
        .map((row) => (Array.isArray(row.User) ? row.User[0]?.email : row.User?.email) ?? "")
        .filter(Boolean)
    ),
  ];
}

export async function userEmail(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data } = await getSupabaseAdmin().from("User").select("email").eq("id", userId).maybeSingle();
  return (data as { email?: string } | null)?.email ?? null;
}

/** The adviser accounts already working in this business's workspace (via their people's ADVISER access). */
export async function advisingOrganisationIds(businessOrganisationId: string): Promise<Set<string>> {
  const db = getSupabaseAdmin();
  const { data: advisers } = await db.from("OrganisationMember").select("userId").eq("organisationId", businessOrganisationId).eq("role", "ADVISER");
  const userIds = ((advisers ?? []) as Array<{ userId: string }>).map((row) => row.userId);
  if (userIds.length === 0) return new Set();
  const { data: homes } = await db.from("OrganisationMember").select("organisationId").in("userId", userIds).neq("role", "ADVISER");
  return new Set(((homes ?? []) as Array<{ organisationId: string }>).map((row) => String(row.organisationId)));
}

export type BusinessRequest = {
  id: string;
  adviserOrganisationId: string;
  adviserName: string;
  adviserLogoUrl: string | null;
  grantId: string | null;
  grantName: string | null;
  message: string;
  status: RequestStatus;
  declineReason: string | null;
  createdAt: string;
  expiresAt: string;
};

type RequestRow = {
  id: string;
  organisationId: string;
  profileId: string | null;
  adviserOrganisationId: string;
  grantId: string | null;
  message: string;
  status: string;
  declineReason: string | null;
  createdAt: string;
  expiresAt: string;
  respondedAt: string | null;
};

const REQUEST_COLUMNS = "id, organisationId, profileId, adviserOrganisationId, grantId, message, status, declineReason, createdAt, expiresAt, respondedAt";

async function grantNames(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data } = await getSupabaseAdmin().from("Grant").select("id, name").in("id", ids);
  return new Map(((data ?? []) as Array<{ id: string; name: string }>).map((g) => [g.id, g.name]));
}

/** A business's requests, newest first. supported is false until migration 084 runs. */
export async function loadBusinessRequests(organisationId: string, now = Date.now()): Promise<{ supported: boolean; requests: BusinessRequest[] }> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("AdviserRequest").select(REQUEST_COLUMNS).eq("organisationId", organisationId).order("createdAt", { ascending: false }).limit(30);
  if (error) {
    if (!requestsTableMissing(error)) console.error("[adviser-requests] Could not load requests:", error.message);
    return { supported: false, requests: [] };
  }
  const rows = (data ?? []) as RequestRow[];
  const adviserIds = [...new Set(rows.map((r) => r.adviserOrganisationId))];
  const { data: orgs } = adviserIds.length ? await db.from("Organisation").select("id, name, brandName, brandLogoUrl").in("id", adviserIds) : { data: [] };
  const orgById = new Map(((orgs ?? []) as Array<{ id: string; name?: string; brandName?: string; brandLogoUrl?: string }>).map((o) => [o.id, o]));
  const grants = await grantNames([...new Set(rows.map((r) => r.grantId).filter((id): id is string => Boolean(id)))]);
  return {
    supported: true,
    requests: rows.map((r) => ({
      id: r.id,
      adviserOrganisationId: r.adviserOrganisationId,
      adviserName: displayName(orgById.get(r.adviserOrganisationId)),
      adviserLogoUrl: safeLogoUrl(orgById.get(r.adviserOrganisationId)?.brandLogoUrl),
      grantId: r.grantId,
      grantName: r.grantId ? grants.get(r.grantId) ?? null : null,
      message: r.message,
      status: shownStatus(r, now),
      declineReason: r.declineReason,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    })),
  };
}

export type InboxRequest = {
  id: string;
  businessOrganisationId: string;
  businessName: string;
  sector: string | null;
  location: string | null;
  grantName: string | null;
  message: string;
  status: RequestStatus;
  createdAt: string;
  expiresAt: string;
  respondedAt: string | null;
};

/**
 * An adviser's requests: open ones first, then the last 30 days of answered ones. Before accepting,
 * the adviser sees only the business's name, sector, location, the grant and the message.
 */
export async function loadAdviserInbox(adviserOrganisationId: string, now = Date.now()): Promise<{ supported: boolean; requests: InboxRequest[] }> {
  const db = getSupabaseAdmin();
  const since = new Date(now - 30 * 86_400_000).toISOString();
  const { data, error } = await db
    .from("AdviserRequest")
    .select(REQUEST_COLUMNS)
    .eq("adviserOrganisationId", adviserOrganisationId)
    .or(`status.eq.pending,createdAt.gte.${since}`)
    .order("createdAt", { ascending: false })
    .limit(50);
  if (error) {
    if (!requestsTableMissing(error)) console.error("[adviser-requests] Could not load inbox:", error.message);
    return { supported: false, requests: [] };
  }
  const rows = (data ?? []) as RequestRow[];
  const profileIds = [...new Set(rows.map((r) => r.profileId).filter((id): id is string => Boolean(id)))];
  const orgIds = [...new Set(rows.map((r) => r.organisationId))];
  const [{ data: profiles }, { data: orgs }, grants] = await Promise.all([
    profileIds.length ? db.from("BusinessProfile").select("id, businessName, sector, location").in("id", profileIds) : Promise.resolve({ data: [] }),
    orgIds.length ? db.from("Organisation").select("id, name").in("id", orgIds) : Promise.resolve({ data: [] }),
    grantNames([...new Set(rows.map((r) => r.grantId).filter((id): id is string => Boolean(id)))]),
  ]);
  const profileById = new Map(((profiles ?? []) as Array<{ id: string; businessName?: string; sector?: string; location?: string }>).map((p) => [p.id, p]));
  const orgById = new Map(((orgs ?? []) as Array<{ id: string; name?: string }>).map((o) => [o.id, o]));
  const requests = rows.map((r) => {
    const profile = r.profileId ? profileById.get(r.profileId) : undefined;
    return {
      id: r.id,
      businessOrganisationId: r.organisationId,
      businessName: String(profile?.businessName || orgById.get(r.organisationId)?.name || "A business"),
      sector: profile?.sector?.trim() || null,
      location: profile?.location?.trim() || null,
      grantName: r.grantId ? grants.get(r.grantId) ?? null : null,
      message: r.message,
      status: shownStatus(r, now),
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      respondedAt: r.respondedAt,
    };
  });
  // Open requests first, each group newest first.
  requests.sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.createdAt.localeCompare(a.createdAt));
  return { supported: true, requests };
}

/**
 * The hourly sweep: remind advisers on day 3, close requests after day 7 and tell the business.
 * Each row is claimed with a conditional update first, so overlapping runs never email twice.
 */
export async function sweepAdviserRequests(now = Date.now()): Promise<{ supported: boolean; reminded: number; expired: number }> {
  const db = getSupabaseAdmin();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com";
  const nowIso = new Date(now).toISOString();
  const { data, error } = await db
    .from("AdviserRequest")
    .select("id, organisationId, profileId, adviserOrganisationId, grantId, requestedById, message, status, createdAt, expiresAt, reminderSentAt")
    .eq("status", "pending")
    .order("createdAt", { ascending: true })
    .limit(500);
  if (error) {
    if (requestsTableMissing(error)) return { supported: false, reminded: 0, expired: 0 };
    throw new Error(`adviser request sweep: ${error.message}`);
  }
  type Row = { id: string; organisationId: string; profileId: string | null; adviserOrganisationId: string; grantId: string | null; requestedById: string | null; message: string; status: string; createdAt: string; expiresAt: string; reminderSentAt: string | null };
  const rows = (data ?? []) as Row[];

  async function names(row: Row) {
    const [{ data: profile }, { data: adviser }, { data: grant }] = await Promise.all([
      row.profileId ? db.from("BusinessProfile").select("businessName").eq("id", row.profileId).maybeSingle() : Promise.resolve({ data: null }),
      db.from("Organisation").select("name, brandName").eq("id", row.adviserOrganisationId).maybeSingle(),
      row.grantId ? db.from("Grant").select("name").eq("id", row.grantId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return {
      businessName: String((profile as { businessName?: string } | null)?.businessName ?? "A business"),
      adviserName: displayName(adviser as { name?: string; brandName?: string } | null),
      grantName: (grant as { name?: string } | null)?.name ?? null,
    };
  }

  let reminded = 0;
  let expired = 0;
  for (const row of rows) {
    if (dueToExpire(row, now)) {
      const { data: claimed } = await db.from("AdviserRequest").update({ status: "expired" }).eq("id", row.id).eq("status", "pending").lte("expiresAt", nowIso).select("id");
      if (!claimed?.length) continue;
      expired++;
      const email = requestOutcomeEmail({ outcome: "expired", ...(await names(row)), appUrl });
      const requester = await userEmail(row.requestedById);
      for (const to of requester ? [requester] : await contactEmails(row.organisationId)) await sendEmail(to, email.subject, email.html).catch(() => undefined);
    } else if (dueForReminder(row, now)) {
      const { data: claimed } = await db.from("AdviserRequest").update({ reminderSentAt: nowIso }).eq("id", row.id).eq("status", "pending").is("reminderSentAt", null).select("id");
      if (!claimed?.length) continue;
      reminded++;
      const daysLeft = Math.max(1, Math.ceil((Date.parse(row.expiresAt) - now) / 86_400_000));
      const email = newRequestEmail({ ...(await names(row)), message: row.message, appUrl, reminder: true, daysLeft });
      for (const to of await contactEmails(row.adviserOrganisationId, ["OWNER", "ADMIN", "MEMBER"])) await sendEmail(to, email.subject, email.html).catch(() => undefined);
    }
  }
  return { supported: true, reminded, expired };
}
