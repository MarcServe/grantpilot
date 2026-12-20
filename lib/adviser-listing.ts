import { getSupabaseAdmin } from "@/lib/supabase";
import { isMissingColumn } from "@/lib/client-profiles";
import { cleanBrandName, safeLogoUrl } from "@/lib/partner-branding";
import {
  ADVISER_REGIONS,
  SPECIALISMS,
  coversRegion,
  rankAdvisersForGrant,
  regionsForGrant,
  specialismsForGrant,
  type AdviserCard,
  type ListingStatus,
  type OwnListing,
  type RegionKey,
  type SpecialismKey,
} from "@/lib/adviser-specialisms";

export * from "@/lib/adviser-specialisms";

/** Server-side loading for adviser listings. */

const SPECIALISM_KEYS = new Set<string>(SPECIALISMS.map((s) => s.key));
const REGION_KEYS = new Set<string>(ADVISER_REGIONS.map((r) => r.key));

type ListingRow = {
  id: string;
  name?: string | null;
  brandName?: string | null;
  brandLogoUrl?: string | null;
  adviserBio?: string | null;
  adviserSpecialisms?: string[] | null;
  adviserRegions?: string[] | null;
};

function toCard(row: ListingRow): AdviserCard {
  return {
    organisationId: row.id,
    name: cleanBrandName(row.brandName) ?? cleanBrandName(row.name) ?? "Adviser",
    logoUrl: safeLogoUrl(row.brandLogoUrl),
    bio: String(row.adviserBio ?? ""),
    specialisms: (row.adviserSpecialisms ?? []).filter((k) => SPECIALISM_KEYS.has(k)) as SpecialismKey[],
    regions: (row.adviserRegions ?? []).filter((k) => REGION_KEYS.has(k)) as RegionKey[],
  };
}

const LISTING_COLUMNS = "id, name, brandName, brandLogoUrl, adviserBio, adviserSpecialisms, adviserRegions";

function listingColumnMissing(error: { message?: string; code?: string } | null): boolean {
  return ["adviserListingStatus", "adviserSpecialisms", "adviserRegions", "adviserBio", "adviserAcceptingClients", "brandName"].some((c) => isMissingColumn(error, c));
}

/** Approved advisers accepting clients. Empty (never an error) before migration 083 runs. */
export async function listApprovedAdvisers(filter: { specialism?: string | null; region?: string | null } = {}): Promise<AdviserCard[]> {
  let query = getSupabaseAdmin()
    .from("Organisation")
    .select(LISTING_COLUMNS)
    .eq("type", "AGENCY")
    .eq("adviserListingStatus", "approved")
    .eq("adviserAcceptingClients", true)
    .limit(200);
  if (filter.specialism && SPECIALISM_KEYS.has(filter.specialism)) query = query.contains("adviserSpecialisms", [filter.specialism]);
  const { data, error } = await query;
  if (error) {
    if (!listingColumnMissing(error)) console.error("[adviser-listing] Could not load advisers:", error.message);
    return [];
  }
  const cards = ((data ?? []) as ListingRow[]).map(toCard);
  const wanted = filter.region && REGION_KEYS.has(filter.region) && filter.region !== "uk" ? [filter.region] : [];
  return cards.filter((c) => coversRegion(c.regions, wanted)).sort((a, b) => a.name.localeCompare(b.name));
}


/** An organisation's own listing, for its Settings. supported is false until migration 083 runs. */
export async function loadOwnListing(organisationId: string): Promise<OwnListing> {
  const empty: OwnListing = { supported: false, status: null, specialisms: [], regions: [], bio: "", acceptingClients: true };
  const { data, error } = await getSupabaseAdmin()
    .from("Organisation")
    .select("adviserListingStatus, adviserSpecialisms, adviserRegions, adviserBio, adviserAcceptingClients")
    .eq("id", organisationId)
    .maybeSingle();
  if (error) {
    if (!listingColumnMissing(error)) console.error("[adviser-listing] Could not load listing:", error.message);
    return empty;
  }
  const row = (data ?? {}) as { adviserListingStatus?: string | null; adviserSpecialisms?: string[] | null; adviserRegions?: string[] | null; adviserBio?: string | null; adviserAcceptingClients?: boolean | null };
  const status = ["pending", "approved", "rejected"].includes(String(row.adviserListingStatus)) ? (row.adviserListingStatus as ListingStatus) : null;
  return {
    supported: true,
    status,
    specialisms: (row.adviserSpecialisms ?? []).filter((k) => SPECIALISM_KEYS.has(k)) as SpecialismKey[],
    regions: (row.adviserRegions ?? []).filter((k) => REGION_KEYS.has(k)) as RegionKey[],
    bio: String(row.adviserBio ?? ""),
    acceptingClients: row.adviserAcceptingClients !== false,
  };
}

/** Advisers who know this kind of grant, for the grant page. Empty when none match or before 083. */
export async function advisersForGrant(grant: { title?: string | null; sectors?: string[] | null; opportunityType?: string | null; description?: string | null; regions?: string[] | null }, limit = 3): Promise<{ specialisms: SpecialismKey[]; advisers: AdviserCard[] }> {
  const specialisms = specialismsForGrant(grant);
  if (specialisms.length === 0) return { specialisms, advisers: [] };
  const all = await listApprovedAdvisers();
  return { specialisms, advisers: rankAdvisersForGrant(all, specialisms, regionsForGrant(grant.regions), limit) };
}

