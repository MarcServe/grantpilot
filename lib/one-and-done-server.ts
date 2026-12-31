import { getSupabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";
import { generateFounderPackQuestionAnswers, normaliseContent } from "@/lib/founder-pack";
import { assembleFounderPackGrantContext, MAX_FOUNDER_PACK_GRANT_CONTEXT_CHARS } from "@/lib/founder-pack-context";
import { appendPublishedRequirements, loadReviewedGrantDocuments } from "@/lib/reviewed-grant-context";
import { loadFounderPackDraftContext } from "@/lib/founder-pack-vault";
import { grantPreparationPrompts } from "@/lib/grant-preparation-prompts";
import { resolveGrantSourceLinks } from "@/lib/grant-source-links";
import { loadTopMatches } from "@/lib/top-matches";
import { oneAndDoneEmail, questionsToDraft, type ReadyGrant } from "@/lib/one-and-done";
import type { EligibleGrant } from "@/components/grants/eligible-grant-card";

/** The database and AI side of "one and done". The job in inngest/one-and-done.ts runs these as steps. */

export type OneAndDonePick = Pick<
  EligibleGrant,
  "grantId" | "grantName" | "funder" | "deadline" | "fitChecks" | "detailUrl" | "applicationUrl" | "directApplicationUrl" | "applicationUrlQuality" | "funderSiteHost"
>;

/** The top picks for the business, slimmed to what the job needs (kept small for Inngest step output). */
export async function loadOneAndDonePicks(orgId: string, profileId: string): Promise<OneAndDonePick[]> {
  const { picks } = await loadTopMatches(orgId, profileId);
  return picks.map(({ grant }) => ({
    grantId: grant.grantId,
    grantName: grant.grantName,
    funder: grant.funder,
    deadline: grant.deadline,
    fitChecks: grant.fitChecks,
    detailUrl: grant.detailUrl ?? null,
    applicationUrl: grant.applicationUrl ?? null,
    directApplicationUrl: grant.directApplicationUrl ?? null,
    applicationUrlQuality: grant.applicationUrlQuality ?? null,
    funderSiteHost: grant.funderSiteHost ?? null,
  }));
}

/** The only link we send someone to: a verified application start or the funder's own page. */
export function directLinkFor(pick: OneAndDonePick): string | null {
  return resolveGrantSourceLinks({ ...pick, id: pick.grantId, name: pick.grantName }).directUrl;
}

/**
 * Drafts the application answers for one grant from the Business DNA, the grant's published
 * questions (or the standard ones when they haven't been read) and its eligibility assessment,
 * and saves them to the Data Vault. Returns the saved draft's id.
 */
export async function draftAnswersForGrant(input: { orgId: string; profileId: string; userId: string; pick: OneAndDonePick }): Promise<string> {
  const db = getSupabaseAdmin();
  const { orgId, profileId, userId, pick } = input;
  const { data: profile, error: profileError } = await db.from("BusinessProfile").select("*").eq("id", profileId).eq("organisationId", orgId).maybeSingle();
  if (profileError || !profile) throw new Error("Business profile not found");

  const reviewed = await loadReviewedGrantDocuments(db, [pick.grantId]);
  const doc = reviewed.documents.get(pick.grantId);
  // Only the form's own questions; eligibility criteria aren't application questions, so a grant
  // with criteria but no published questions gets the standard ones instead.
  const hasFormQuestions = Boolean(doc?.workload?.some((item) => item.kind === "question"));
  const questions = questionsToDraft(doc && hasFormQuestions ? grantPreparationPrompts(doc, {}).questions : []);

  const { data: eligibility } = await db
    .from("EligibilityAssessment")
    .select("grant_id, profile_id, organisation_id, score, decision, summary, reasons, missing_criteria, met_criteria, Grant(id, name, funder, eligibility, description, objectives)")
    .eq("organisation_id", orgId)
    .eq("profile_id", profileId)
    .eq("grant_id", pick.grantId);
  const context = assembleFounderPackGrantContext([], (eligibility ?? []) as Record<string, unknown>[], [], undefined)?.trim().slice(0, MAX_FOUNDER_PACK_GRANT_CONTEXT_CHARS);
  const grounded = appendPublishedRequirements(context, reviewed.documents, true);
  const vault = await loadFounderPackDraftContext(db, orgId, profileId);

  const { answers } = await generateFounderPackQuestionAnswers(profile as Record<string, unknown>, { questions, outputMode: "draft_answer" }, `${grounded}${vault}`);
  const title = `Prepared for ${pick.grantName}`.slice(0, 200);
  const content = normaliseContent({
    grantApplicationDraft: answers.map((a) => ({ question: a.question, answer: a.draftAnswer })),
    evidenceChecklist: [...new Set(answers.flatMap((a) => a.missingEvidence))],
    nextSteps: [...new Set(answers.flatMap((a) => a.suggestedProfileUpdates))],
  });
  const { data: saved, error } = await db
    .from("FounderFundingPack")
    .insert({
      organisationId: orgId,
      profileId,
      createdById: userId,
      type: "funding_readiness",
      status: "generated",
      inputs: {
        packName: title,
        customDocumentTitle: title,
        documentTypes: ["grant_application_draft", "evidence_checklist", "next_steps"],
        selectedApplicationIds: [],
        selectedEligibleGrantIds: [pick.grantId],
        draftOnly: true,
        source: "one_and_done",
      },
      content,
    })
    .select("id")
    .single();
  if (error || !saved) throw new Error(`Could not save the draft: ${error?.message ?? "unknown"}`);
  return String(saved.id);
}

/** Sends the "ready" email to the person who started it, and logs it like other notifications. */
export async function sendOneAndDoneEmail(input: { orgId: string; profileId: string; userId: string; grants: ReadyGrant[]; notDraftedForPlan: number }): Promise<{ sent: boolean; error?: string }> {
  const db = getSupabaseAdmin();
  const [{ data: user }, { data: profile }] = await Promise.all([
    db.from("User").select("id, email").eq("id", input.userId).maybeSingle(),
    db.from("BusinessProfile").select("businessName, completionScore").eq("id", input.profileId).eq("organisationId", input.orgId).maybeSingle(),
  ]);
  const email = String(user?.email ?? "").trim();
  if (!email) return { sent: false, error: "No email address for this user" };
  const message = oneAndDoneEmail({
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://www.grantscopilot.com",
    businessName: (profile?.businessName as string | null) ?? null,
    grants: input.grants,
    notDraftedForPlan: input.notDraftedForPlan,
    completion: Number(profile?.completionScore ?? 0),
  });
  const result = await sendEmail(email, message.subject, message.html);
  await db.from("NotificationLog").insert({ userId: input.userId, channel: "email", type: "one_and_done_ready", status: result.success ? "sent" : "failed", error: result.error ?? null });
  // Throw so the job's step retries a provider failure rather than finishing without the email.
  if (!result.success) throw new Error(`One-and-done email failed: ${result.error ?? "unknown"}`);
  return { sent: true };
}
