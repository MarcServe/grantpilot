import { sendEmail } from "./email";
import { sendWhatsApp, sendWhatsAppWithTemplate } from "./whatsapp";
import { getSupabaseAdmin } from "./supabase";
import { buildEmailHtml, buildWhatsAppMessage } from "./notification-templates";
import { organisationAllowsCapability } from "./plan-check";
import { buildDigestWhatsAppTemplateVariables } from "./whatsapp-digest-template";
import { resolveWhatsAppTemplateForType } from "./whatsapp-template-config";
import { appBaseUrl } from "@/lib/app-url";

interface NotifyUser {
  id: string;
  email: string;
  phoneNumber: string | null;
  whatsappOptIn: boolean;
}

export type NotificationType =
  | "application_started"
  | "review_required"
  | "application_submitted"
  | "application_failed"
  | "application_login_required"
  | "application_needs_info"
  | "deadline_reminder"
  | "daily_grant_update"
  | "deadline_daily_update"
  | "eligibility_upgrade_prompt"
  | "business_dna_match_health"
  | "profile_completion_reminder"
  | "welcome"
  | "grant_match"
  | "grant_match_high"
  | "grant_scan_digest"
  | "subscription_activated"
  | "subscription_upgraded"
  | "subscription_cancelled"
  | "outcome_feedback_reminder";

export interface DigestGrantItem {
  grantId: string;
  grantName: string;
  /** Funder and closing date, so two records of one scheme are sent once. */
  funder?: string | null;
  deadline?: string | null;
  score: number;
  summary?: string;
  /** URL quality used to separate direct application links from grant information pages. */
  applicationUrlQuality?: string | null;
  applicationUrlKind?: string | null;
  /** Source used for scoring; WhatsApp alerts only use trusted strong sources. */
  scoringSource?: string | null;
  /** Timestamp of the latest trusted eligibility score; used to keep daily digests fresh. */
  scoredAt?: string | null;
  /** Timestamp the grant was added/imported; used to split WhatsApp digests by fresh opportunity age. */
  grantAddedAt?: string | null;
  startApplicationToken?: string;
  /** Labels of required documents the user has not uploaded (for reminder in digest). */
  missingDocuments?: string[];
  /** For "within reach" grants: what to do to improve eligibility (in sync with dashboard work needed). */
  improvementPlan?: { gaps?: string[]; actions?: string[] } | null;
  /** Criteria the profile does not yet meet. */
  missingCriteria?: string[];
}

export interface NotificationPayload {
  grantName?: string;
  grantId?: string;
  applicationId?: string;
  deadline?: string;
  appUrl?: string;
  /** Eligibility score 0-100 for grant_match_high */
  score?: number;
  /** One-time token for approve-by-link (e.g. from WhatsApp/email) */
  approveToken?: string;
  /** Token for start-application-by-link (deadline_reminder, digest) */
  startApplicationToken?: string;
  /** For grant_scan_digest: list of grants with View + Start application links */
  grants?: DigestGrantItem[];
  /** For grant_scan_digest: partial-fit grants worth reviewing, shown separately from strong matches. */
  withinReachGrants?: DigestGrantItem[];
  /** For grant_scan_digest: lower scored grants still worth keeping visible. */
  otherGrants?: DigestGrantItem[];
  /** For grant_scan_digest: recently emailed grants still worth a second look, shown as a small reminder section. */
  previousScanGrants?: DigestGrantItem[];
  /** Business/profile name for digest subject and body */
  profileName?: string;
  /** Business profile completion percentage for onboarding/profile-completion prompts. */
  profileCompletion?: number;
  /** Subscription plan name for billing notifications */
  planName?: string;
  /** Number of submitted apps awaiting outcome feedback (outcome_feedback_reminder) */
  pendingOutcomeCount?: number;
  /** Grant titles to preview in outcome reminder email */
  outcomeGrantNames?: string[];
  /** Labels for details required before the application can continue. */
  needsInputLabels?: string[];
  /** Count of grants considered by a daily scan/update. */
  checkedGrantsCount?: number;
  /** Count of opportunities included in a daily scan/update. */
  matchedGrantsCount?: number;
  /** Count of deadline reminders included in a daily deadline update. */
  deadlineReminderCount?: number;
  /** Count of within-reach grants used by Business DNA match-health prompts. */
  withinReachCount?: number;
  /** Days since the last current/actionable 85%+ match. */
  daysWithoutHighMatch?: number;
  /** Top match-health blockers shown to the user. */
  matchHealthBlockers?: string[];
  /** Suggested safe profile improvements shown to the user. */
  matchHealthActions?: string[];
}

export interface NotifyOptions {
  /** When false, skip email (e.g. org eligibility preference). Default: send email when user has one. */
  sendEmail?: boolean;
  /** When false, skip WhatsApp for this notification (e.g. org preference for eligibility digest). */
  sendWhatsApp?: boolean;
}

const PLAN_GATED_NOTIFICATION_TYPES = new Set<NotificationType>([
  "deadline_reminder",
  "deadline_daily_update",
  "daily_grant_update",
  "grant_match",
  "grant_match_high",
  "grant_scan_digest",
  "business_dna_match_health",
  "outcome_feedback_reminder",
]);

/**
 * Proactive emails a user can switch off. Emails about an application the user started,
 * their account or their subscription are always sent.
 */
const OPT_OUT_EMAIL_NOTIFICATION_TYPES = new Set<NotificationType>([
  "deadline_reminder",
  "deadline_daily_update",
  "daily_grant_update",
  "grant_match",
  "grant_match_high",
  "grant_scan_digest",
  "business_dna_match_health",
  "eligibility_upgrade_prompt",
  "profile_completion_reminder",
  "outcome_feedback_reminder",
]);

export function notificationRespectsEmailOptOut(type: NotificationType): boolean {
  return OPT_OUT_EMAIL_NOTIFICATION_TYPES.has(type);
}

async function organisationOptedOutOfEmail(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  organisationId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("EligibilityNotificationPreference")
    .select("notify_email")
    .eq("organisation_id", organisationId)
    .maybeSingle();
  if (error) {
    console.error("[notify] email preference lookup failed", organisationId, error.message);
    return false;
  }
  return (data as { notify_email?: boolean | null } | null)?.notify_email === false;
}

function notificationRequiresPaidPlan(type: NotificationType): boolean {
  return PLAN_GATED_NOTIFICATION_TYPES.has(type);
}

const WHATSAPP_OPPORTUNITY_NOTIFICATION_TYPES = new Set<NotificationType>([
  "daily_grant_update",
  "grant_match",
  "grant_match_high",
  "grant_scan_digest",
]);

function notificationCanUseWhatsAppOpportunityAlerts(type: NotificationType): boolean {
  return WHATSAPP_OPPORTUNITY_NOTIFICATION_TYPES.has(type);
}

async function logPlanSkippedNotification(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  users: NotifyUser[],
  type: NotificationType,
  options?: NotifyOptions
): Promise<void> {
  const rows: Record<string, unknown>[] = [];
  for (const user of users) {
    if (options?.sendEmail !== false && user.email) {
      rows.push({
        userId: user.id,
        channel: "email",
        type,
        status: "skipped",
        error: "plan_requires_paid_notifications",
      });
    }
    if (options?.sendWhatsApp !== false && user.whatsappOptIn && user.phoneNumber) {
      rows.push({
        userId: user.id,
        channel: "whatsapp",
        type,
        status: "skipped",
        error: "plan_requires_paid_notifications",
      });
    }
  }
  if (rows.length > 0) {
    await supabase.from("NotificationLog").insert(rows);
  }
}

export async function notifyUser(
  user: NotifyUser,
  type: NotificationType,
  payload: NotificationPayload,
  options?: NotifyOptions
): Promise<void> {
  const appUrl = payload.appUrl?.trim().replace(/\/+$/, "") || appBaseUrl();

  const supabase = getSupabaseAdmin();

  if (options?.sendEmail !== false && user.email) {
    const { subject, html } = buildEmailHtml(type, payload, appUrl);
    const result = await sendEmail(user.email, subject, html);
    await supabase.from("NotificationLog").insert({
      userId: user.id,
      channel: "email",
      type,
      status: result.success ? "sent" : "failed",
      error: result.error ?? null,
    });
  }

  if (options?.sendWhatsApp === false) {
    // Org opted out of WhatsApp for this notification type (e.g. eligibility digest).
  } else if (user.whatsappOptIn && user.phoneNumber) {
    const template = resolveWhatsAppTemplateForType(type);

    // Prefer approved Content Templates. Deadline reminders keep a legacy body fallback
    // so a missing template env var does not silently suppress urgent notifications.
    if (template.kind === "grant_match" && template.contentSid) {
      const linkUrl =
        type === "grant_match_high" && payload.startApplicationToken
          ? `${appUrl}/start-application?token=${encodeURIComponent(payload.startApplicationToken)}`
          : payload.grantId
            ? `${appUrl}/grants/${payload.grantId}`
            : `${appUrl}/grants`;
      const grantUrl = String(linkUrl).replace(/[\r\n\t]+/g, " ").trim() || `${appUrl}/grants`;
      const score = payload.score != null ? String(Math.round(Number(payload.score))) : "85";
      const grantName = (payload.grantName ?? "Grant").replace(/[\r\n\t]+/g, " ").trim() || "Grant";
      const result = await sendWhatsAppWithTemplate(user.phoneNumber, template.contentSid, {
        "1": score,
        "2": grantName,
        "3": grantUrl,
      });
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
      };
      if (result.twilioSid ?? result.twilioStatus) {
        logPayload.metadata = { twilioSid: result.twilioSid ?? null, twilioStatus: result.twilioStatus ?? null };
      }
      await supabase.from("NotificationLog").insert(logPayload);
    } else if (template.kind === "digest_body_trial" && type === "grant_scan_digest") {
      const digestVariables = buildDigestWhatsAppTemplateVariables(payload, appUrl);
      const result = await sendWhatsApp(user.phoneNumber, buildWhatsAppMessage(type, payload, appUrl));
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
        metadata: {
          twilioSid: result.twilioSid ?? null,
          twilioStatus: result.twilioStatus ?? null,
          fallback: "rich_digest_body_trial",
          strongCount: digestVariables.strongCount,
        },
      };
      await supabase.from("NotificationLog").insert(logPayload);
    } else if ((template.kind === "digest" || template.kind === "digest_single_match") && template.contentSid) {
      const digestVariables = buildDigestWhatsAppTemplateVariables(payload, appUrl);
      const result = await sendWhatsAppWithTemplate(
        user.phoneNumber,
        template.contentSid,
        template.kind === "digest"
          ? digestVariables.digestTemplateVariables
          : digestVariables.grantMatchTemplateVariables
      );
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
        metadata: {
          twilioSid: result.twilioSid ?? null,
          twilioStatus: result.twilioStatus ?? null,
          fallback: template.kind === "digest" ? "digest_template" : "grant_match_template",
          strongCount: digestVariables.strongCount,
          ...(template.fallbackExpired ? { fallbackExpired: true } : {}),
        },
      };
      await supabase.from("NotificationLog").insert(logPayload);
    } else if (template.kind === "deadline" && template.contentSid) {
      const startUrl = payload.startApplicationToken
        ? `${appUrl}/start-application?token=${encodeURIComponent(payload.startApplicationToken)}`
        : `${appUrl}/grants/${payload.grantId ?? ""}`;
      const result = await sendWhatsAppWithTemplate(user.phoneNumber, template.contentSid, {
        "1": payload.grantName ?? "Grant",
        "2": payload.deadline ?? "soon",
        "3": startUrl,
      });
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
      };
      if (result.twilioSid ?? result.twilioStatus) {
        logPayload.metadata = { twilioSid: result.twilioSid ?? null, twilioStatus: result.twilioStatus ?? null };
      }
      await supabase.from("NotificationLog").insert(logPayload);
    } else if (template.kind === "needs_info" && template.contentSid) {
      const applicationUrl = payload.applicationId
        ? `${appUrl}/applications/${payload.applicationId}`
        : `${appUrl}/applications`;
      const details = (payload.needsInputLabels ?? [])
        .filter((label) => typeof label === "string" && label.trim().length > 0)
        .slice(0, 3)
        .join("; ") || "a few required details";
      const result = await sendWhatsAppWithTemplate(user.phoneNumber, template.contentSid, {
        "1": payload.grantName ?? "your grant",
        "2": details,
        "3": applicationUrl,
      });
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
      };
      if (result.twilioSid ?? result.twilioStatus) {
        logPayload.metadata = { twilioSid: result.twilioSid ?? null, twilioStatus: result.twilioStatus ?? null };
      }
      await supabase.from("NotificationLog").insert(logPayload);
    } else if (type === "deadline_reminder") {
      const result = await sendWhatsApp(user.phoneNumber, buildWhatsAppMessage(type, payload, appUrl));
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: result.success ? "sent" : "failed",
        error: result.error ?? null,
      };
      if (result.twilioSid ?? result.twilioStatus) {
        logPayload.metadata = {
          twilioSid: result.twilioSid ?? null,
          twilioStatus: result.twilioStatus ?? null,
          fallback: type === "deadline_reminder" ? "legacy_body" : "digest_body",
        };
      }
      await supabase.from("NotificationLog").insert(logPayload);
    } else {
      const logPayload: Record<string, unknown> = {
        userId: user.id,
        channel: "whatsapp",
        type,
        status: "skipped",
        error: template.error ?? "whatsapp_requires_template",
      };
      if (type === "grant_scan_digest" && template.fallbackExpired) {
        logPayload.metadata = { fallbackExpired: true };
      }
      await supabase.from("NotificationLog").insert(logPayload);
    }
  } else if (user.whatsappOptIn && !user.phoneNumber) {
    await supabase.from("NotificationLog").insert({
      userId: user.id,
      channel: "whatsapp",
      type,
      status: "skipped",
      error: "no_phone",
    });
  } else if (!user.whatsappOptIn && user.phoneNumber) {
    await supabase.from("NotificationLog").insert({
      userId: user.id,
      channel: "whatsapp",
      type,
      status: "skipped",
      error: "not_opted_in",
    });
  }
}

function toNotifyUser(raw: Record<string, unknown> | null | undefined): NotifyUser | null {
  if (!raw) return null;
  const id = (raw.id ?? raw.user_id) as string | undefined;
  const email = (raw.email as string) ?? "";
  const phoneNumber = (raw.phoneNumber ?? raw.phone_number) as string | null | undefined;
  const whatsappOptIn = Boolean(raw.whatsappOptIn ?? raw.whatsapp_opt_in);
  if (!id || !email) return null;
  return {
    id,
    email,
    phoneNumber: phoneNumber ?? null,
    whatsappOptIn,
  };
}

async function getNotifyUsersForOrg(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  organisationId: string
): Promise<NotifyUser[]> {
  const userColumns = "id, email, phoneNumber, whatsappOptIn";
  let { data: members = [] } = await supabase
    .from("OrganisationMember")
    .select(`*, User(${userColumns})`)
    .eq("organisationId", organisationId)
    .neq("role", "VIEWER");

  if (!members?.length) {
    const alt = await supabase
      .from("OrganisationMember")
      .select(`*, User(${userColumns})`)
      .eq("organisation_id", organisationId)
      .neq("role", "VIEWER");
    members = alt.data ?? [];
  }
  if (!members?.length) {
    const altSnake = await supabase
      .from("OrganisationMember")
      .select("*, User(id, email, phone_number, whatsapp_opt_in)")
      .eq("organisation_id", organisationId)
      .neq("role", "VIEWER");
    members = altSnake.data ?? [];
  }

  return (Array.isArray(members) ? members : [])
    // An adviser in a client's workspace gets no emails from it (approve links among them): the
    // client decides, and the adviser's own account keeps its own notifications.
    .filter((m: Record<string, unknown>) => m.role !== "ADVISER")
    .map((m: Record<string, unknown>) => toNotifyUser((m.User ?? m.user) as Record<string, unknown> | null))
    .filter((u): u is NotifyUser => u != null);
}

export async function orgHasNotificationSince(
  organisationId: string,
  types: readonly NotificationType[],
  since: Date
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const users = await getNotifyUsersForOrg(supabase, organisationId);
  if (users.length === 0) return false;

  const { data } = await supabase
    .from("NotificationLog")
    .select("id")
    .in("userId", users.map((u) => u.id))
    .in("type", types)
    .eq("status", "sent")
    .gte("createdAt", since.toISOString())
    .limit(1);

  return (data?.length ?? 0) > 0;
}

export async function orgHasNotificationChannelSince(
  organisationId: string,
  types: readonly NotificationType[],
  channel: "email" | "whatsapp",
  since: Date
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const users = await getNotifyUsersForOrg(supabase, organisationId);
  if (users.length === 0) return false;

  const { data } = await supabase
    .from("NotificationLog")
    .select("id")
    .in("userId", users.map((u) => u.id))
    .in("type", types)
    .eq("channel", channel)
    .eq("status", "sent")
    .gte("createdAt", since.toISOString())
    .limit(1);

  return (data?.length ?? 0) > 0;
}

/**
 * Notify all members of an organisation (excluding viewers).
 */
export async function notifyOrgMembers(
  organisationId: string,
  type: NotificationType,
  payload: NotificationPayload,
  options?: NotifyOptions
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const withUser = await getNotifyUsersForOrg(supabase, organisationId);

  if (notificationRequiresPaidPlan(type)) {
    if (!(await organisationAllowsCapability(organisationId, "proactive_notifications"))) {
      await logPlanSkippedNotification(supabase, withUser, type, options);
      return;
    }
  }

  const effectiveOptions = { ...options };
  if (
    effectiveOptions.sendEmail !== false &&
    notificationRespectsEmailOptOut(type) &&
    (await organisationOptedOutOfEmail(supabase, organisationId))
  ) {
    // The organisation switched emails off. Before this check only the match digests honoured
    // that setting; deadline and reminder emails kept arriving.
    effectiveOptions.sendEmail = false;
  }
  if (
    effectiveOptions.sendWhatsApp !== false &&
    notificationCanUseWhatsAppOpportunityAlerts(type) &&
    !(await organisationAllowsCapability(organisationId, "whatsapp_opportunity_alerts"))
  ) {
    effectiveOptions.sendWhatsApp = false;
  }

  await Promise.allSettled(
    withUser.map((u) => notifyUser(u, type, payload, effectiveOptions))
  );
}
