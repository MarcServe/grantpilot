import { getSupabaseAdmin } from "@/lib/supabase";
import type { BusinessCheckResult, CheckAnalysis, CheckAudience, CheckFact, CheckSummary } from "@/lib/business-check/types";

/** A saved check, as the pages read it. */
export type SavedBusinessCheck = BusinessCheckResult & { id: string; profileId: string | null };

/** A check of the same company is reused for this long before a new one counts against the limit. */
export const REUSE_DAYS = 30;

type Row = {
  id: string;
  profileId: string | null;
  companyNumber: string;
  companyName: string;
  audience: CheckAudience;
  facts: CheckFact[];
  analysis: CheckAnalysis | null;
  gaps: string[];
  summary: CheckSummary;
  createdAt: string;
};

function fromRow(row: Row): SavedBusinessCheck {
  return {
    id: row.id,
    profileId: row.profileId,
    companyNumber: row.companyNumber,
    companyName: row.companyName,
    audience: row.audience,
    checkedAt: row.createdAt,
    facts: row.facts ?? [],
    analysis: row.analysis,
    gaps: row.gaps ?? [],
    summary: row.summary,
  };
}

/** Postgres error for a table or column that does not exist yet (migration 077 not run). */
export function isMissingCheckTable(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === "42P01" || error.code === "42703" || /BusinessCheck|businessCheckSummary/.test(error.message ?? "")));
}

const COLUMNS = "id, profileId, companyNumber, companyName, audience, facts, analysis, gaps, summary, createdAt";

export async function latestCheck(organisationId: string, options: { profileId?: string; companyNumber?: string; audience?: CheckAudience } = {}): Promise<SavedBusinessCheck | null> {
  let query = getSupabaseAdmin().from("BusinessCheck").select(COLUMNS).eq("organisationId", organisationId);
  if (options.profileId) query = query.eq("profileId", options.profileId);
  if (options.companyNumber) query = query.eq("companyNumber", options.companyNumber);
  if (options.audience) query = query.eq("audience", options.audience);
  const { data, error } = await query.order("createdAt", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (!isMissingCheckTable(error)) console.warn("[business-check] load", error.message);
    return null;
  }
  return data ? fromRow(data as unknown as Row) : null;
}

export async function listChecks(organisationId: string, audience: CheckAudience, limit = 20): Promise<SavedBusinessCheck[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("BusinessCheck")
    .select(COLUMNS)
    .eq("organisationId", organisationId)
    .eq("audience", audience)
    .order("createdAt", { ascending: false })
    .limit(limit);
  if (error) {
    if (!isMissingCheckTable(error)) console.warn("[business-check] list", error.message);
    return [];
  }
  return ((data ?? []) as unknown as Row[]).map(fromRow);
}

export async function getCheck(organisationId: string, id: string): Promise<SavedBusinessCheck | null> {
  const { data, error } = await getSupabaseAdmin().from("BusinessCheck").select(COLUMNS).eq("organisationId", organisationId).eq("id", id).maybeSingle();
  if (error) {
    if (!isMissingCheckTable(error)) console.warn("[business-check] get", error.message);
    return null;
  }
  return data ? fromRow(data as unknown as Row) : null;
}

export async function saveCheck(
  result: BusinessCheckResult,
  context: { organisationId: string; profileId: string | null; createdById: string | null },
): Promise<SavedBusinessCheck> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("BusinessCheck")
    .insert({
      organisationId: context.organisationId,
      profileId: context.profileId,
      companyNumber: result.companyNumber,
      companyName: result.companyName,
      audience: result.audience,
      facts: result.facts,
      analysis: result.analysis,
      gaps: result.gaps,
      summary: result.summary,
      createdById: context.createdById,
    })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  // A business's own check also sets the traits matching reads.
  if (result.audience === "self" && context.profileId) {
    const { record: _record, ...traits } = result.summary;
    void _record;
    const { error: profileError } = await db.from("BusinessProfile").update({ businessCheckSummary: traits }).eq("id", context.profileId);
    if (profileError && !isMissingCheckTable(profileError)) console.warn("[business-check] profile summary", profileError.message);
  }
  return fromRow(data as unknown as Row);
}

export function isFresh(check: { checkedAt: string } | null, now = Date.now()): boolean {
  return Boolean(check && now - Date.parse(check.checkedAt) < REUSE_DAYS * 86_400_000);
}
