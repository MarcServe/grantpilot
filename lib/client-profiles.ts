/**
 * Client profiles: business profiles an adviser keeps for their clients. They have their own
 * allowance per plan and never count against the account's own business profiles.
 */
import { getSupabaseAdmin } from "@/lib/supabase";

/** True for a Postgres or PostgREST error about a column that does not exist yet. */
export function isMissingColumn(error: { message?: string; code?: string } | null | undefined, column: string): boolean {
  if (!error) return false;
  return (error.code === "42703" || error.code === "PGRST204" || /does not exist|could not find/i.test(error.message ?? "")) && (error.message ?? "").includes(column);
}

/** Whether a profile row is a client's profile. */
export function isClientProfile(profile: unknown): boolean {
  return Boolean(profile && typeof profile === "object" && (profile as { isClient?: unknown }).isClient === true);
}

/**
 * How many of an account's profiles are its own business profiles and how many are clients'.
 * Before migration 078 there are no client profiles, so every profile is the account's own.
 */
export async function countProfiles(organisationId: string): Promise<{ own: number; clients: number; clientsSupported: boolean }> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("BusinessProfile").select("id, isClient").eq("organisationId", organisationId);
  if (error && isMissingColumn(error, "isClient")) {
    const { count } = await db.from("BusinessProfile").select("id", { count: "exact", head: true }).eq("organisationId", organisationId);
    return { own: count ?? 0, clients: 0, clientsSupported: false };
  }
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{ isClient?: boolean | null }>;
  const clients = rows.filter((row) => row.isClient === true).length;
  return { own: rows.length - clients, clients, clientsSupported: true };
}

/** The account's client profiles by company number, to show which checks already have one. */
export async function clientProfileIdsByCompany(organisationId: string): Promise<Map<string, string>> {
  const { data, error } = await getSupabaseAdmin()
    .from("BusinessProfile")
    .select("id, registrationNumber")
    .eq("organisationId", organisationId)
    .eq("isClient", true);
  if (error) return new Map();
  return new Map(
    ((data ?? []) as Array<{ id: string; registrationNumber: string | null }>)
      .filter((row) => row.registrationNumber)
      .map((row) => [String(row.registrationNumber), row.id]),
  );
}
