"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { homeMembership } from "@/lib/account-type";
import { clientsForGrant, planBulkStart, MAX_BULK_START } from "@/lib/grant-clients";
import { startApplication } from "@/lib/start-application";
import { getOrganisationPlanKey } from "@/lib/plan-check";
import { PLAN_CAPABILITY_MESSAGES, planAllows } from "@/lib/plan-features";

/**
 * Start draft applications for several clients on one grant. Never autopilot: each client still
 * reviews and submits. Client profiles start in your account; a client's own workspace in theirs.
 */
export async function startDraftApplications(grantId: string, profileIds: string[]) {
  const { user } = await getActiveOrg();
  const own = homeMembership(user.memberships);
  if (!own?.organisationId) return { error: "We couldn't find your account." };
  if (!planAllows(await getOrganisationPlanKey(String(own.organisationId)), "bulk_draft_applications")) {
    return { error: PLAN_CAPABILITY_MESSAGES.bulk_draft_applications, upgrade: true };
  }
  const advised = (user.memberships as Array<{ role?: string; organisationId?: string }>).filter((m) => m.role === "ADVISER").map((m) => String(m.organisationId));
  const clients = await clientsForGrant(grantId, String(own.organisationId), advised);
  const plan = planBulkStart(Array.isArray(profileIds) ? profileIds.map(String) : [], clients);
  if (plan.notYours.length) return { error: "Some of those businesses aren't your clients." };

  const started: string[] = [];
  const failed: Array<{ name: string; reason: string }> = [];
  for (const client of plan.start) {
    const role = client.location === "profile" ? String(own.role ?? "OWNER") : "ADVISER";
    const result = await startApplication({ organisationId: client.organisationId, userId: String(user.id), role }, { grantId, profileId: client.profileId, autopilot: false }).catch((e) => ({
      status: 500,
      body: { error: e instanceof Error ? e.message : "Something went wrong" },
    }));
    if (result.status === 200) started.push(client.name);
    else failed.push({ name: client.name, reason: result.body.error ?? "Could not start" });
  }
  revalidatePath(`/grants/${grantId}`);
  revalidatePath("/clients");
  return { started, alreadyApplied: plan.alreadyApplied.map((c) => c.name), failed, overLimit: plan.overLimit, max: MAX_BULK_START };
}
