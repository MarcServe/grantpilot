"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { canRespond, contactEmails, displayName, requestOutcomeEmail, userEmail } from "@/lib/adviser-requests";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com";
}

/**
 * The adviser answers a request. Accepting adds the person who accepts to the business's workspace
 * as an ADVISER, the same access an accepted client invite gives.
 */
export async function respondToAdviserRequest(requestId: string, decision: "accepted" | "declined", reason?: string): Promise<{ error?: string; success?: boolean }> {
  if (decision !== "accepted" && decision !== "declined") return { error: "Choose accept or decline." };
  const { user } = await getActiveOrg();
  const userId = String((user as { id?: string }).id ?? "");
  const db = getSupabaseAdmin();

  const { data: found } = await db.from("AdviserRequest").select("id, adviserOrganisationId").eq("id", requestId).maybeSingle();
  if (!found) return { error: "That request was not found." };
  const adviserOrganisationId = String((found as { adviserOrganisationId: string }).adviserOrganisationId);
  const membership = (user.memberships as Array<{ organisationId?: string; role?: string }>).find((m) => m.organisationId === adviserOrganisationId);
  if (!membership || !canRespond(membership.role)) return { error: "Only people in the adviser’s own account can answer this request." };

  const note = String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null;
  // Claim the request only while it is still open, so a withdraw, expiry or second click can't race it.
  const { data: claimed, error } = await db
    .from("AdviserRequest")
    .update({ status: decision, respondedById: userId || null, respondedAt: new Date().toISOString(), declineReason: decision === "declined" ? note : null })
    .eq("id", requestId)
    .eq("adviserOrganisationId", adviserOrganisationId)
    .eq("status", "pending")
    .gt("expiresAt", new Date().toISOString())
    .select("organisationId, profileId, grantId, requestedById");
  if (error) return { error: "Could not save your answer. Please try again." };
  const request = (claimed ?? [])[0] as { organisationId: string; profileId: string | null; grantId: string | null; requestedById: string | null } | undefined;
  if (!request) return { error: "This request has already been answered, withdrawn or closed." };

  if (decision === "accepted") {
    const { error: memberError } = await db
      .from("OrganisationMember")
      .upsert({ id: `member-${userId}-${request.organisationId}`, userId, organisationId: request.organisationId, role: "ADVISER" }, { onConflict: "userId,organisationId", ignoreDuplicates: true });
    if (memberError) {
      await db.from("AdviserRequest").update({ status: "pending", respondedById: null, respondedAt: null }).eq("id", requestId);
      return { error: "Could not add you to their workspace. Please try again." };
    }
  }

  const [{ data: adviserOrg }, { data: profile }, { data: grant }] = await Promise.all([
    db.from("Organisation").select("name, brandName").eq("id", adviserOrganisationId).maybeSingle(),
    request.profileId ? db.from("BusinessProfile").select("businessName").eq("id", request.profileId).maybeSingle() : Promise.resolve({ data: null }),
    request.grantId ? db.from("Grant").select("name").eq("id", request.grantId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const email = requestOutcomeEmail({
    outcome: decision,
    reason: note,
    businessName: String((profile as { businessName?: string } | null)?.businessName ?? "your business"),
    adviserName: displayName(adviserOrg as { name?: string; brandName?: string } | null),
    grantName: (grant as { name?: string } | null)?.name ?? null,
    appUrl: appUrl(),
  });
  const requester = await userEmail(request.requestedById);
  const recipients = requester ? [requester] : await contactEmails(request.organisationId);
  for (const to of recipients) await sendEmail(to, email.subject, email.html).catch(() => undefined);

  revalidatePath("/clients");
  return { success: true };
}
