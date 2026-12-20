"use server";

import { revalidatePath } from "next/cache";
import { getActiveOrg } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ownMembership } from "@/lib/account-type";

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
  revalidatePath("/", "layout");
  return { success: true, href: kind === "adviser" ? "/clients" : "/dashboard" };
}
