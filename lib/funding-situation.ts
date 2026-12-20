import { CIRCUMSTANCES, type Circumstance } from "@/lib/blocker-counts";
import { getSupabaseAdmin } from "@/lib/supabase";

export type FundingSituation = { text: string; circumstances: Circumstance[]; savedAt: string };

const IDS = new Set<string>(CIRCUMSTANCES.map(({ id }) => id));

export function cleanFundingSituation(value: unknown): FundingSituation | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { text?: unknown; circumstances?: unknown; savedAt?: unknown };
  const circumstances = (Array.isArray(raw.circumstances) ? raw.circumstances : [])
    .map(String)
    .filter((id): id is Circumstance => IDS.has(id));
  const text = typeof raw.text === "string" ? raw.text.trim().slice(0, 600) : "";
  if (circumstances.length === 0 && !text) return null;
  return { text, circumstances: [...new Set(circumstances)], savedAt: typeof raw.savedAt === "string" ? raw.savedAt : new Date().toISOString() };
}

/** Postgres error for a column that does not exist yet (migration 076 not run). */
export function isMissingSituationColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === "42703" || /fundingSituation/.test(error.message ?? "")));
}

/** The saved situation, or null (also when the column has not been added yet). */
export async function loadFundingSituation(profileId: string): Promise<FundingSituation | null> {
  const { data, error } = await getSupabaseAdmin().from("BusinessProfile").select("fundingSituation").eq("id", profileId).maybeSingle();
  if (error) {
    if (!isMissingSituationColumn(error)) console.warn("[funding-situation] load", error.message);
    return null;
  }
  return cleanFundingSituation((data as { fundingSituation?: unknown } | null)?.fundingSituation);
}
