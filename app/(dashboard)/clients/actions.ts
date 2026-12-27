"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg, setActiveOrgCookie, setActiveProfileCookie } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { canSwitchView, homeMembership, ownMembership } from "@/lib/account-type";
import { cookies } from "next/headers";
import { ACCOUNT_VIEW_COOKIE } from "@/lib/account-view";

/** Set the account up as an adviser, incubator or partner (AGENCY), or back to a business (FOUNDER). */
export async function setAccountType(kind: "adviser" | "business", organisationName?: string) {
  const { user } = await getActiveOrg();
  const own = ownMembership(user.memberships);
  if (!own?.organisationId || (own.role !== "OWNER" && own.role !== "ADMIN")) return { error: "Only the account owner can change this." };
  const update: Record<string, unknown> = { type: kind === "adviser" ? "AGENCY" : "FOUNDER" };
  const name = String(organisationName ?? "").replace(/\s+/g, " ").trim();
  if (name) {
    if (name.length > 120) return { error: "Keep the organisation name under 120 characters." };
    update.name = name;
  }
  const { error } = await getSupabaseAdmin().from("Organisation").update(update).eq("id", own.organisationId);
  if (error) return { error: error.message };
  // Back in your own account, on your own business: not on a client profile left open.
  await setActiveOrgCookie(String(own.organisationId));
  const ownProfiles = ((own as { organisation?: { profiles?: Array<{ id?: string; isClient?: boolean; createdAt?: string }> } }).organisation?.profiles ?? [])
    .filter((p) => !p.isClient)
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
  if (kind === "business" && ownProfiles[0]?.id) await setActiveProfileCookie(ownProfiles[0].id);
  revalidatePath("/", "layout");
  return { success: true, href: kind === "adviser" ? "/clients" : "/dashboard" };
}

/**
 * Switch between the adviser view (your clients) and your own business, without changing the
 * account: colleagues, clients and your listing stay as they are. Remembered in this browser.
 */
export async function switchAccountView(view: "adviser" | "business") {
  const { user } = await getActiveOrg();
  if (!canSwitchView(user.memberships)) return { error: "Switching views is for owners of an adviser account with their own business profile." };
  const home = homeMembership(user.memberships) as { organisationId?: string; organisation?: { profiles?: Array<{ id?: string; isClient?: boolean; createdAt?: string }> } };
  const jar = await cookies();
  await setActiveOrgCookie(String(home.organisationId));
  if (view === "business") {
    const ownProfile = (home.organisation?.profiles ?? [])
      .filter((p) => p.isClient !== true)
      .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")))[0];
    if (ownProfile?.id) await setActiveProfileCookie(ownProfile.id);
    jar.set(ACCOUNT_VIEW_COOKIE, "business", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  } else {
    jar.delete(ACCOUNT_VIEW_COOKIE);
  }
  revalidatePath("/", "layout");
  return { success: true, href: view === "business" ? "/dashboard" : "/clients" };
}

/** The adviser's own account and the client organisations they advise, for checks below. */
async function adviserScope() {
  const { user } = await getActiveOrg();
  const own = homeMembership(user.memberships);
  const advised = (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
  return { ownOrgId: own?.organisationId ? String(own.organisationId) : null, advised };
}

/** Set a client's cohort and private note, kept on the adviser's account. */
export async function saveClientNotes(profileId: string, cohort: string | null, notes: string | null) {
  const { ownOrgId, advised } = await adviserScope();
  if (!ownOrgId) return { error: "We couldn't find your account." };
  const db = getSupabaseAdmin();
  const { data: profile } = await db.from("BusinessProfile").select("id, organisationId, isClient").eq("id", profileId).maybeSingle();
  const row = profile as { organisationId?: string; isClient?: boolean } | null;
  const yours = row && ((row.organisationId === ownOrgId && row.isClient === true) || advised.includes(String(row.organisationId)));
  if (!yours) return { error: "That client was not found." };
  const cleanCohort = String(cohort ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  const cleanNotes = String(notes ?? "").trim().slice(0, 1000) || null;
  const { error } = await db
    .from("adviser_clients")
    .upsert({ adviser_org_id: ownOrgId, profile_id: profileId, cohort: cleanCohort, notes: cleanNotes, updated_at: new Date().toISOString() }, { onConflict: "adviser_org_id,profile_id" });
  if (error) return { error: /adviser_clients/.test(error.message) ? "Cohorts are being switched on. Please try again shortly." : error.message };
  revalidatePath("/clients");
  return { success: true };
}
