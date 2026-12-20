"use server";

import { revalidatePath } from "next/cache";
import { criteriaProfileCompletionScore } from "@/lib/profile-completion";
import { missingReadinessColumn, preserveReadinessMetadata, restoreReadinessMetadata } from "@/lib/profile-readiness-compat";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getActiveOrg, setActiveProfileCookie } from "@/lib/auth";
import {
  step1Schema,
  step2Schema,
  step3Schema,
  step4Schema,
  step6Schema,
  step7Schema,
  notificationPreferencesSchema,
  Step1Data,
  Step2Data,
  Step3Data,
  Step4Data,
  Step6Data,
  Step7Data,
  NotificationPreferencesData,
} from "@/lib/validations/profile";
import { normalizeEligibilityFacts } from "@/lib/eligibility-facts";
import { syncGrantMemoryFromProfile } from "@/lib/grant-memory";
import {
  requestEligibilityRefresh,
  requestProfileEligibilityBackfill,
} from "@/lib/eligibility-refresh-trigger";
import { analyseWebsite } from "@/lib/website-intelligence";
import { generateAndStoreProfileEmbedding } from "@/lib/embeddings";
import { PLAN_LIMITS } from "@/lib/plans";
import { getCheck } from "@/lib/business-check/store";
import { countProfiles, isMissingColumn } from "@/lib/client-profiles";
import { profileUpdateRow, profileUpdatesFromCheck } from "@/lib/business-check/profile-fill";
import { runBusinessCheck } from "@/lib/business-check/run";
import type { BusinessCheckResult } from "@/lib/business-check/types";
import { PLAN_CAPABILITY_MESSAGES } from "@/lib/plan-features";
import {
  getOrganisationPlanKey,
  organisationAllowsCapability,
} from "@/lib/plan-check";
import { syncEligibilityWhatsAppPreference } from "@/lib/eligibility-preferences";

const PROFILE_DOCUMENT_BATCH_SIZE = 20;

async function getOrgId(): Promise<string> {
  const { orgId } = await getActiveOrg();
  return orgId;
}

async function recalcAndSaveCompletionScore(profileId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase
    .from("BusinessProfile")
    .select("*")
    .eq("id", profileId)
    .single();
  if (!profile) return;
  const score = criteriaProfileCompletionScore(profile);
  await supabase
    .from("BusinessProfile")
    .update({ completionScore: score })
    .eq("id", profileId);
}

async function syncGrantMemoryForProfile(profileId: string): Promise<void> {
  try {
    const orgId = await getOrgId();
    await syncGrantMemoryFromProfile(profileId, orgId);
  } catch {
    // non-fatal
  }
}

async function refreshProfileEmbedding(profileId: string): Promise<void> {
  generateAndStoreProfileEmbedding(profileId).catch((err) =>
    console.error("[profile] Embedding generation failed:", err),
  );
}

async function triggerEligibilityForProfile(
  organisationId: string,
  profileId: string,
  source: string,
): Promise<void> {
  revalidatePath("/grants/eligible");
  revalidatePath("/dashboard");
  revalidatePath("/grants/[id]", "page");
  await requestEligibilityRefresh(organisationId, source);
  await requestProfileEligibilityBackfill(organisationId, profileId, source);
}

function optionalNumber(value: unknown): number | null {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function loadProfileDocuments(profileId: string) {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("Document")
    .select("*")
    .eq("profileId", profileId)
    .order("createdAt", { ascending: false })
    .limit(PROFILE_DOCUMENT_BATCH_SIZE);

  return data ?? [];
}

async function getOrCreateProfile(organisationId: string) {
  if (!organisationId?.trim()) {
    throw new Error("Organisation ID is required to load or create profile.");
  }
  const supabase = getSupabaseAdmin();
  const { activeProfileId } = await getActiveOrg();

  if (activeProfileId) {
    const { data: activeProfile } = await supabase
      .from("BusinessProfile")
      .select("*")
      .eq("organisationId", organisationId)
      .eq("id", activeProfileId)
      .maybeSingle();

    if (activeProfile) {
      const documents = await loadProfileDocuments(activeProfile.id);
      return {
        ...restoreReadinessMetadata(activeProfile),
        documents,
      };
    }
  }

  const { data: existing } = await supabase
    .from("BusinessProfile")
    .select("*")
    .eq("organisationId", organisationId)
    .order("createdAt", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const documents = await loadProfileDocuments(existing.id);
    return {
      ...restoreReadinessMetadata(existing),
      documents,
    };
  }

  const plan = await getOrganisationPlanKey(organisationId);
  const profileLimit = PLAN_LIMITS[plan].profiles;
  const { own: profileCount } = await countProfiles(organisationId);
  if (profileCount >= profileLimit) {
    throw new Error(
      `Your plan allows up to ${profileLimit} business profile(s). Upgrade on Billing to add more.`,
    );
  }

  const id = crypto.randomUUID();
  const { data: created, error } = await supabase
    .from("BusinessProfile")
    .insert({
      id,
      organisationId,
      businessName: "",
      sector: "",
      missionStatement: "",
      description: "",
      location: "",
      fundingMin: 0,
      fundingMax: 0,
      fundingPurposes: [],
      fundingDetails: null,
      funderLocations: [],
      preferredOpportunityTypes: [],
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(error?.message ?? "Failed to create profile");
  }

  return {
    ...created,
    documents: [],
  };
}

export async function getProfile() {
  const orgId = await getOrgId();
  return getOrCreateProfile(orgId);
}

export async function createBusinessProfile(data: { businessName: string }) {
  const businessName = data.businessName?.trim();
  if (!businessName) return { error: "Business name is required." };
  if (businessName.length > 140)
    return { error: "Business name must be 140 characters or fewer." };

  const { orgId } = await getActiveOrg();
  const supabase = getSupabaseAdmin();
  const plan = await getOrganisationPlanKey(orgId);
  const profileLimit = PLAN_LIMITS[plan].profiles;

  // Client profiles have their own allowance and never count here.
  const { own: count } = await countProfiles(orgId);

  if (count >= profileLimit) {
    return {
      error: `Your ${plan.replace("_", " ").toLowerCase()} plan allows up to ${profileLimit} business profile${profileLimit === 1 ? "" : "s"}. Upgrade on Billing to add more.`,
    };
  }

  const id = crypto.randomUUID();
  const { data: created, error } = await supabase
    .from("BusinessProfile")
    .insert({
      id,
      organisationId: orgId,
      businessName,
      sector: "",
      missionStatement: "",
      description: "",
      location: "",
      fundingMin: 0,
      fundingMax: 0,
      fundingPurposes: [],
      fundingDetails: null,
      funderLocations: [],
      preferredOpportunityTypes: [],
    })
    .select("id, businessName")
    .single();

  if (error || !created) {
    return { error: error?.message ?? "Failed to create business profile." };
  }

  await setActiveProfileCookie(created.id);
  return { success: true, profileId: created.id };
}

export async function switchBusinessProfile(profileId: string) {
  const requestedProfileId = profileId?.trim();
  if (!requestedProfileId) return { error: "Business profile is required." };

  const { orgId } = await getActiveOrg();
  const { data: profile, error } = await getSupabaseAdmin()
    .from("BusinessProfile")
    .select("id, businessName")
    .eq("organisationId", orgId)
    .eq("id", requestedProfileId)
    .maybeSingle();

  if (error) return { error: error.message };
  if (!profile)
    return { error: "Business profile not found for this account." };

  await setActiveProfileCookie(profile.id);
  return { success: true, profileId: profile.id };
}

export async function saveStep1(data: Step1Data) {
  const parsed = step1Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  const newUrl = parsed.data.websiteUrl?.trim() || null;
  const { data: updated, error: updateError } = await supabase
    .from("BusinessProfile")
    .update({
      businessName: parsed.data.businessName,
      tradingName: parsed.data.tradingName || null,
      businessType: parsed.data.businessType || null,
      legalStructure: parsed.data.legalStructure || null,
      businessStage: parsed.data.businessStage || null,
      businessSizeBand: parsed.data.businessSizeBand || null,
      founderEmploymentStatus: parsed.data.founderEmploymentStatus || null,
      registrationNumber: parsed.data.registrationNumber ?? null,
      charityNumber: parsed.data.charityNumber || null,
      vatNumber: parsed.data.vatNumber || null,
      yearEstablished: optionalNumber(parsed.data.yearEstablished),
      incorporationDate: parsed.data.incorporationDate || null,
      tradingStartDate: parsed.data.tradingStartDate || null,
      employeeCount: optionalNumber(parsed.data.employeeCount),
      expectedEmployeeGrowth: parsed.data.expectedEmployeeGrowth || null,
      location: parsed.data.location,
      registeredAddress: parsed.data.registeredAddress || null,
      operatingAddress: parsed.data.operatingAddress || null,
      postcode: parsed.data.postcode || null,
      country: parsed.data.country || null,
      region: parsed.data.region || null,
      localAuthority: parsed.data.localAuthority || null,
      areasServed: parsed.data.areasServed || null,
      primaryContactName: parsed.data.primaryContactName || null,
      primaryContactRole: parsed.data.primaryContactRole || null,
      primaryContactEmail: parsed.data.primaryContactEmail || null,
      primaryContactPhone: parsed.data.primaryContactPhone || null,
      primaryContactLinkedIn: parsed.data.primaryContactLinkedIn || null,
      preferredContactMethod: parsed.data.preferredContactMethod || null,
      funderLocations: parsed.data.funderLocations ?? [],
      websiteUrl: newUrl,
    })
    .eq("id", profile.id)
    .select()
    .single();

  if (updateError || !updated)
    return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.step1.saved");

  const previousUrl = (profile as Record<string, unknown>).websiteUrl as
    | string
    | null;
  if (newUrl && newUrl !== previousUrl) {
    analyseAndSaveWebsiteIntelligence(profile.id, newUrl, orgId).catch((err) =>
      console.error("[website-intelligence] Background analysis failed:", err),
    );
  }

  return { success: true };
}

async function analyseAndSaveWebsiteIntelligence(
  profileId: string,
  url: string,
  organisationId: string,
): Promise<void> {
  try {
    if (
      !(await organisationAllowsCapability(
        organisationId,
        "website_intelligence_refresh",
      ))
    )
      return;

    console.info(
      `[website-intelligence] Analysing ${url} for profile ${profileId}`,
    );
    const intelligence = await analyseWebsite(url);
    const supabase = getSupabaseAdmin();
    await supabase
      .from("BusinessProfile")
      .update({ websiteIntelligence: intelligence })
      .eq("id", profileId);
    console.info(
      `[website-intelligence] Saved ${intelligence.length} chars for profile ${profileId}`,
    );
  } catch (err) {
    console.error(`[website-intelligence] Failed for ${url}:`, err);
  }
}

export async function saveStep2(data: Step2Data) {
  const parsed = step2Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  const { data: updated, error: updateError } = await supabase
    .from("BusinessProfile")
    .update({
      sector: parsed.data.sector,
      missionStatement: parsed.data.missionStatement,
      description: parsed.data.description,
    })
    .eq("id", profile.id)
    .select()
    .single();

  if (updateError || !updated)
    return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.step2.saved");

  return { success: true };
}

async function saveProfileWithReadinessCompat(orgId: string, profile: Record<string, unknown>, updates: Record<string, unknown>) {
  const metadata = { ...profile, ...updates };
  const details = typeof updates.fundingDetails === "string" ? updates.fundingDetails
    : updates.fundingDetails === null ? null : typeof profile.fundingDetails === "string" ? profile.fundingDetails : null;
  const supabase = getSupabaseAdmin();
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await supabase.from("BusinessProfile").update(updates)
      .eq("id", String(profile.id)).eq("organisationId", orgId).select().single();
    if (!result.error) return result;
    const missing = missingReadinessColumn(result.error);
    if (!missing || !(missing in updates)) return result;
    delete updates[missing];
    updates.fundingDetails = preserveReadinessMetadata(details, metadata);
  }
  return { data: null, error: { message: "Unable to save profile. Your answers are still in the form. Please try again." } };
}

export async function saveStep3(data: Step3Data) {
  const parsed = step3Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const { data: updated, error: updateError } = await saveProfileWithReadinessCompat(orgId, profile, {
      employeeCount: parsed.data.employeeCount ?? null,
      contractorCount: optionalNumber(parsed.data.contractorCount),
      annualRevenue: parsed.data.annualRevenue ?? null,
      profitLoss: parsed.data.profitLoss || null,
      cashReserves: parsed.data.cashReserves || null,
      financialProjections: parsed.data.financialProjections || null,
      previousGrantExperience: parsed.data.previousGrantExperience || null,
      previousGrants: parsed.data.previousGrants ?? null,
      previousGrantHistory: parsed.data.previousGrantHistory || null,
    });

  if (updateError || !updated) return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.step3.saved");

  return { success: true };
}

export async function saveStep4(data: Step4Data) {
  const parsed = step4Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const updates: Record<string, unknown> = {
    fundingMin: parsed.data.fundingMin,
    fundingMax: parsed.data.fundingMax,
    fundingPurposes: parsed.data.fundingPurposes,
    preferredOpportunityTypes: parsed.data.preferredOpportunityTypes ?? [],
    fundingDetails: parsed.data.fundingDetails ?? null,
    fundingUrgency: parsed.data.fundingUrgency || null,
    fundingPosition: parsed.data.fundingPosition || null,
    documentReadiness: parsed.data.documentReadiness || null,
    coFundingCapacity: parsed.data.coFundingCapacity || null,
    reimbursementReadiness: parsed.data.reimbursementReadiness || null,
    coFundingAvailable: parsed.data.coFundingAvailable || null,
    matchFundingDetails: parsed.data.matchFundingDetails || null,
    fundingNeededBy: parsed.data.fundingNeededBy || null,
    personalGuarantee: parsed.data.personalGuarantee || null,
  };
  const { data: updated, error: updateError } = await saveProfileWithReadinessCompat(orgId, profile, updates);
  if (updateError || !updated) return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.step4.saved");

  return { success: true };
}

export async function saveStep6(data: Step6Data) {
  const parsed = step6Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  const { data: updated, error: updateError } = await supabase
    .from("BusinessProfile")
    .update({
      directorNames: parsed.data.directorNames || null,
      directorProfiles: parsed.data.directorProfiles || null,
      teamMembers: parsed.data.teamMembers || null,
      boardMembers: parsed.data.boardMembers || null,
      founderBackground: parsed.data.founderBackground || null,
      projectTitle: parsed.data.projectTitle || null,
      projectSummary: parsed.data.projectSummary || null,
      problemStatement: parsed.data.problemStatement || null,
      proposedSolution: parsed.data.proposedSolution || null,
      projectObjectives: parsed.data.projectObjectives || null,
      expectedOutcomes: parsed.data.expectedOutcomes || null,
      projectStartDate: parsed.data.projectStartDate || null,
      projectEndDate: parsed.data.projectEndDate || null,
      beneficiaryGroups: parsed.data.beneficiaryGroups || null,
      beneficiaryCount: optionalNumber(parsed.data.beneficiaryCount),
      geographicImpact: parsed.data.geographicImpact || null,
      diversityInclusionImpact: parsed.data.diversityInclusionImpact || null,
      jobsCreated: optionalNumber(parsed.data.jobsCreated),
      revenueGrowthExpected: parsed.data.revenueGrowthExpected || null,
      co2Reduction: parsed.data.co2Reduction || null,
      productivityImprovements: parsed.data.productivityImprovements || null,
      milestones: parsed.data.milestones || null,
      deliverables: parsed.data.deliverables || null,
      partnerOrganisations: parsed.data.partnerOrganisations || null,
      collaborationDetails: parsed.data.collaborationDetails || null,
      risksMitigation: parsed.data.risksMitigation || null,
      exitStrategy: parsed.data.exitStrategy || null,
      projectSustainabilityPlan: parsed.data.projectSustainabilityPlan || null,
      socialImpact: parsed.data.socialImpact || null,
      innovationCapabilities: parsed.data.innovationCapabilities || null,
      sustainabilityInitiatives: parsed.data.sustainabilityInitiatives || null,
      communityEngagement: parsed.data.communityEngagement || null,
      keyAchievements: parsed.data.keyAchievements || null,
      teamExpertise: parsed.data.teamExpertise || null,
    })
    .eq("id", profile.id)
    .select()
    .single();

  if (updateError || !updated)
    return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.step6.saved");

  return { success: true };
}

export async function saveStep7(data: Step7Data) {
  const parsed = step7Schema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);
  const eligibilityFacts = normalizeEligibilityFacts(
    parsed.data.eligibilityFacts,
  );

  const supabase = getSupabaseAdmin();
  const { data: updated, error: updateError } = await supabase
    .from("BusinessProfile")
    .update({ eligibilityFacts })
    .eq("id", profile.id)
    .select()
    .single();

  if (updateError || !updated)
    return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(
    orgId,
    profile.id,
    "profile.eligibility_facts.saved",
  );

  return { success: true };
}

export async function saveTeamVault(
  data: Pick<
    Step6Data,
    | "directorNames"
    | "directorProfiles"
    | "teamMembers"
    | "boardMembers"
    | "teamExpertise"
  >,
) {
  const parsed = step6Schema
    .pick({
      directorNames: true,
      directorProfiles: true,
      teamMembers: true,
      boardMembers: true,
      teamExpertise: true,
    })
    .safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  const { data: updated, error: updateError } = await supabase
    .from("BusinessProfile")
    .update({
      directorNames: parsed.data.directorNames || null,
      directorProfiles: parsed.data.directorProfiles || null,
      teamMembers: parsed.data.teamMembers || null,
      boardMembers: parsed.data.boardMembers || null,
      teamExpertise: parsed.data.teamExpertise || null,
    })
    .eq("id", profile.id)
    .select()
    .single();

  if (updateError || !updated)
    return { error: updateError?.message ?? "Update failed" };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(
    orgId,
    profile.id,
    "data-vault.team.saved",
  );

  return { success: true };
}

export async function saveDocument(doc: {
  name: string;
  url: string;
  type: string;
  size: number;
  category?: string | null;
}) {
  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  const insert: Record<string, unknown> = {
    profileId: profile.id,
    name: doc.name,
    url: doc.url,
    type: doc.type,
    size: doc.size,
  };
  if (doc.category != null && doc.category !== "") {
    insert.category = doc.category;
  }
  const { error } = await supabase.from("Document").insert(insert);

  if (error) return { error: error.message };
  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await triggerEligibilityForProfile(
    orgId,
    profile.id,
    "profile.document.saved",
  );
  return { success: true };
}

export async function removeDocument(documentId: string) {
  const orgId = await getOrgId();
  const profile = await getOrCreateProfile(orgId);

  const supabase = getSupabaseAdmin();
  await supabase
    .from("Document")
    .delete()
    .eq("id", documentId)
    .eq("profileId", profile.id);

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  await triggerEligibilityForProfile(
    orgId,
    profile.id,
    "profile.document.removed",
  );
  return { success: true };
}

export async function updateNotificationPreferences(
  data: NotificationPreferencesData,
) {
  const parsed = notificationPreferencesSchema.safeParse(data);
  if (!parsed.success) return { error: "Invalid data" };

  const { user, orgId } = await getActiveOrg();
  const userId = (user as { id?: string }).id;
  if (!userId) return { error: "User not found" };
  if (
    parsed.data.whatsappOptIn &&
    !(await organisationAllowsCapability(orgId, "whatsapp_opportunity_alerts"))
  ) {
    return { error: PLAN_CAPABILITY_MESSAGES.whatsapp_opportunity_alerts };
  }

  const supabase = getSupabaseAdmin();
  const update: Record<string, unknown> = {
    phoneNumber: parsed.data.phoneNumber ?? null,
    whatsappOptIn: parsed.data.whatsappOptIn,
  };
  if (parsed.data.whatsappOptIn) {
    update.whatsappOptInAt = new Date().toISOString();
  }

  const { error } = await supabase.from("User").update(update).eq("id", userId);

  if (error) return { error: error.message };
  try {
    await syncEligibilityWhatsAppPreference(orgId, parsed.data.whatsappOptIn);
  } catch (e) {
    return {
      error:
        e instanceof Error
          ? e.message
          : "Could not sync eligibility WhatsApp preference",
    };
  }
  return { success: true };
}

/**
 * Save public-record values from the business's own check into its Business DNA: every empty field,
 * and only the differences the business chose to replace.
 */
export async function applyBusinessCheckUpdates(checkId: string, accept: string[]) {
  const { orgId, activeProfileId } = await getActiveOrg();
  const check = await getCheck(orgId, checkId);
  if (!check || check.audience !== "self") return { error: "That business check was not found." };
  const profile = await getOrCreateProfile(orgId);
  if (activeProfileId && profile.id !== activeProfileId) return { error: "Switch to the business this check is for first." };

  const plan = profileUpdatesFromCheck(check, profile as Record<string, unknown>);
  const row = profileUpdateRow(plan, Array.isArray(accept) ? accept.map(String) : []);
  if (Object.keys(row).length === 0) return { updated: 0 };

  const { error } = await getSupabaseAdmin().from("BusinessProfile").update(row).eq("id", profile.id);
  if (error) return { error: error.message };

  await recalcAndSaveCompletionScore(profile.id);
  await syncGrantMemoryForProfile(profile.id);
  refreshProfileEmbedding(profile.id);
  await triggerEligibilityForProfile(orgId, profile.id, "profile.business_check.applied");
  revalidatePath("/business-check");
  revalidatePath("/profile");
  return { updated: Object.keys(row).length };
}

/**
 * Turn an adviser's client check into a client profile in the adviser's account, filled from the
 * public record, so matching, fit checks and applications work for that client. Opens it.
 */
export async function createClientProfileFromCheck(checkId: string) {
  const { orgId } = await getActiveOrg();
  const check = await getCheck(orgId, checkId);
  if (!check || check.audience !== "adviser") return { error: "That client check was not found." };
  const supabase = getSupabaseAdmin();

  // A client profile already made from this company: open it rather than make another.
  const { data: existing, error: lookupError } = await supabase
    .from("BusinessProfile")
    .select("id")
    .eq("organisationId", orgId)
    .eq("isClient", true)
    .eq("registrationNumber", check.companyNumber)
    .limit(1)
    .maybeSingle();
  if (lookupError && isMissingColumn(lookupError, "isClient")) {
    return { error: "Client profiles are being switched on. Please try again shortly." };
  }
  if (lookupError) return { error: lookupError.message };
  if (existing) {
    await setActiveProfileCookie(existing.id);
    return { success: true, profileId: existing.id, href: "/grants/eligible", existing: true };
  }

  const plan = await getOrganisationPlanKey(orgId);
  const allowance = PLAN_LIMITS[plan].clientProfiles;
  const { clients } = await countProfiles(orgId);
  if (clients >= allowance) {
    return {
      error: `Your plan keeps up to ${allowance} client profile${allowance === 1 ? "" : "s"}. Upgrade on Billing to add more, or remove a client you no longer work with.`,
      code: "LIMIT_REACHED" as const,
    };
  }

  // A check saved before checks kept their record values (company type, dates, SIC, employees,
  // past grants) can only offer the name and number: read the public record again for those.
  let source: Pick<BusinessCheckResult, "companyNumber" | "companyName" | "summary" | "checkedAt"> = check;
  if (!check.summary.record) {
    try {
      source = await runBusinessCheck(check.companyNumber, "adviser", { analyse: false });
    } catch (error) {
      console.warn("[client-profile] fresh record", error);
    }
  }
  const fill = profileUpdateRow(profileUpdatesFromCheck(source, {}), []);
  const { record: _record, ...traits } = check.summary;
  void _record;
  const id = crypto.randomUUID();
  const { data: created, error } = await supabase
    .from("BusinessProfile")
    .insert({
      id,
      organisationId: orgId,
      businessName: check.companyName,
      sector: "",
      missionStatement: "",
      description: "",
      location: "",
      fundingMin: 0,
      fundingMax: 0,
      fundingPurposes: [],
      fundingDetails: null,
      funderLocations: ["UK"],
      preferredOpportunityTypes: [],
      ...fill,
      isClient: true,
      businessCheckId: check.id,
      businessCheckSummary: traits,
    })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Could not create the client profile." };

  await setActiveProfileCookie(created.id);
  await recalcAndSaveCompletionScore(created.id);
  await triggerEligibilityForProfile(orgId, created.id, "profile.client.created");
  revalidatePath("/business-check/clients");
  // What public records can't say: what the money is for, and how much.
  return { success: true, profileId: created.id, href: "/profile?step=4&field=fundingPurposes&client=1", existing: false };
}
