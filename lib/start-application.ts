/**
 * Starting an application for one business on one grant: the checks, the Application row, the
 * form-filling session the worker picks up, usage, tasks and notices. Shared by
 * POST /api/applications/start and an adviser's bulk draft start.
 */
import { getSupabaseAdmin } from "@/lib/supabase";
import { notifyOrgMembers } from "@/lib/notify";
import { inngest } from "@/inngest/client";
import { checkUsageLimit, recordUsage } from "@/lib/plan-check";
import { createDefaultTasksForApplication } from "@/lib/application-tasks";
import { requestEligibilityRefresh } from "@/lib/eligibility-refresh-trigger";
import { buildSessionItems, matchPortalRecipe } from "@/lib/session-items";
import { isGrantActionableNow } from "@/lib/grant-actionability";
import { isVerifiedApplicationQuality } from "@/lib/grant-application-url-quality";
import { ADVISER_BLOCKED_MESSAGE, canAct } from "@/lib/permissions";

export type StartInput = { grantId: string; profileId: string; autopilot?: boolean; focusNotes?: string };
export type StartContext = { organisationId: string; userId: string; role: string };
export type StartResult = { status: number; body: { error?: string; detail?: string; applicationId?: string; sessionPublicId?: string } };

export async function startApplication(ctx: StartContext, input: StartInput): Promise<StartResult> {
  const { organisationId: orgId, userId, role } = ctx;
  const { grantId, profileId, autopilot = false } = input;
  // Autopilot submits by itself, so only the business owner may switch it on.
  if (autopilot && !canAct(role, "submit_application")) return { status: 403, body: { error: ADVISER_BLOCKED_MESSAGE } };

  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase.from("BusinessProfile").select("id").eq("id", profileId).eq("organisationId", orgId).maybeSingle();
  if (!profile) return { status: 404, body: { error: "Profile not found" } };

  const { data: grant } = await supabase
    .from("Grant")
    .select("id, name, applicationUrl, directApplicationUrl, applicationUrlQuality, deadline, url_status, eligibility, description, objectives")
    .eq("id", grantId)
    .single();
  if (!grant) return { status: 404, body: { error: "Grant not found" } };

  if (!isGrantActionableNow(grant as { deadline?: string | null; url_status?: string | null; eligibility?: string | null; description?: string | null; objectives?: string | null })) {
    return { status: 400, body: { error: "This grant appears closed, stale, or has a broken application link. Please choose a current grant or use 'Apply by link' with an updated URL." } };
  }

  const quality = (grant as { applicationUrlQuality?: string | null }).applicationUrlQuality;
  const directUrl = (grant as { directApplicationUrl?: string | null }).directApplicationUrl;
  const applicationStartUrl = directUrl ?? grant.applicationUrl;
  if (!isVerifiedApplicationQuality(quality) || !applicationStartUrl) {
    return { status: 409, body: { error: "This grant does not have a verified direct application form yet. Use Find application form or review the original grant page first." } };
  }

  const { allowed } = await checkUsageLimit(orgId, "autofill");
  if (!allowed) return { status: 403, body: { error: "You've reached your application prep limit this month. Upgrade your plan to continue." } };

  // One application per business per grant. An account can hold several businesses (an adviser's
  // clients, or a group's companies), so this is checked per profile, not per account.
  const { data: existing } = await supabase.from("Application").select("id").eq("organisationId", orgId).eq("profileId", profileId).eq("grantId", grantId).maybeSingle();
  if (existing) return { status: 409, body: { error: "Application already exists for this grant", applicationId: existing.id } };

  const { data: assessmentOverride } = await supabase
    .from("EligibilityAssessment")
    .select("profile_overrides")
    .eq("organisation_id", orgId)
    .eq("profile_id", profileId)
    .eq("grant_id", grantId)
    .maybeSingle();
  const profileOverrides = (assessmentOverride as { profile_overrides?: Record<string, string | null> } | null)?.profile_overrides ?? null;

  const applicationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const { data: application, error: appError } = await supabase
    .from("Application")
    .insert({
      id: applicationId,
      organisationId: orgId,
      createdById: userId,
      grantId,
      profileId,
      focusNotes: input.focusNotes?.trim() || null,
      profile_overrides: profileOverrides && Object.keys(profileOverrides).length > 0 ? profileOverrides : null,
      status: "FILLING",
      createdAt: now,
      updatedAt: now,
    })
    .select("id")
    .single();
  if (appError || !application) {
    console.error("[APPLICATION_START] create application failed", appError);
    const detail = appError?.message ?? appError?.details ?? null;
    return { status: 500, body: { error: "Failed to create application", ...(detail ? { detail } : {}) } };
  }

  const publicId = `grantapp_${application.id}`;
  const portalRecipe = matchPortalRecipe(applicationStartUrl);
  const sessionItems = buildSessionItems({ autopilot, portalRecipe });
  const { data: session, error: sessionError } = await supabase
    .from("cu_sessions")
    .insert({
      public_id: publicId,
      task_type: "grant_application",
      status: "running",
      total_items: sessionItems.length,
      processed_items: 0,
      organisation_id: orgId,
      business_profile_id: profileId,
    })
    .select("id")
    .single();
  if (sessionError || !session) {
    await supabase.from("Application").update({ status: "FAILED" }).eq("id", application.id);
    console.error("[APPLICATION_START] session creation failed", sessionError);
    return { status: 500, body: { error: "Failed to create execution session" } };
  }

  const items = sessionItems.map((item) => ({
    session_id: session.id,
    task_type: item.task_type,
    action: item.action,
    grant_id: grantId,
    grant_name: grant.name,
    grant_url: applicationStartUrl,
    status: "pending",
    ...(item.extra_data ? { extra_data: item.extra_data } : {}),
  }));
  const { error: itemsError } = await supabase.from("cu_session_items").insert(items);
  if (itemsError) {
    console.error("[APPLICATION_START] items creation failed", itemsError);
    await supabase.from("cu_sessions").update({ status: "failed", error_log: `Failed to create execution steps: ${itemsError.message}` }).eq("id", session.id);
    await supabase.from("Application").update({ status: "FAILED", updatedAt: new Date().toISOString() }).eq("id", application.id);
    return { status: 500, body: { error: "Failed to create execution steps", detail: itemsError.message } };
  }

  await recordUsage(orgId, "autofill");
  createDefaultTasksForApplication({
    applicationId: application.id,
    organisationId: orgId,
    grantId,
    grantDeadline: (grant as { deadline?: string } | null)?.deadline ?? null,
  }).catch(console.error);
  notifyOrgMembers(orgId, "application_started", { grantName: grant.name, applicationId: application.id }).catch(console.error);
  inngest.send({ name: "app/session.started", data: { applicationId: application.id, sessionPublicId: publicId } }).catch(console.error);
  await requestEligibilityRefresh(orgId, "applications.start");

  return { status: 200, body: { applicationId: application.id, sessionPublicId: publicId } };
}
