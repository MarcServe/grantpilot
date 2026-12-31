import { getSupabaseAdmin } from "@/lib/supabase";
import { isMissingColumn } from "@/lib/client-profiles";
import { cleanBrandName, safeLogoUrl } from "@/lib/partner-branding";
import { bookingLinkOrNull } from "@/lib/booking-links";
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
  adviserBookingUrl?: string | null;
};

function toCard(row: ListingRow): AdviserCard {
  return {
    organisationId: row.id,
    name: cleanBrandName(row.brandName) ?? cleanBrandName(row.name) ?? "Adviser",
    logoUrl: safeLogoUrl(row.brandLogoUrl),
    bio: String(row.adviserBio ?? ""),
    specialisms: (row.adviserSpecialisms ?? []).filter((k) => SPECIALISM_KEYS.has(k)) as SpecialismKey[],
    regions: (row.adviserRegions ?? []).filter((k) => REGION_KEYS.has(k)) as RegionKey[],
    bookingUrl: bookingLinkOrNull(row.adviserBookingUrl)?.url ?? null,
  };
}

const LISTING_COLUMNS = "id, name, brandName, brandLogoUrl, adviserBio, adviserSpecialisms, adviserRegions";
/** The booking link column (migration 086); queries fall back to the columns above until it exists. */
const BOOKING_COLUMN = "adviserBookingUrl";

function listingColumnMissing(error: { message?: string; code?: string } | null): boolean {
  return ["adviserListingStatus", "adviserSpecialisms", "adviserRegions", "adviserBio", "adviserAcceptingClients", "brandName"].some((c) => isMissingColumn(error, c));
}

/** Approved advisers accepting clients. Empty (never an error) before migration 083 runs. */
export async function listApprovedAdvisers(filter: { specialism?: string | null; region?: string | null } = {}): Promise<AdviserCard[]> {
  const run = (columns: string) => {
    let query = getSupabaseAdmin()
      .from("Organisation")
      .select(columns)
      .eq("type", "AGENCY")
      .eq("adviserListingStatus", "approved")
      .eq("adviserAcceptingClients", true)
      .limit(200);
    if (filter.specialism && SPECIALISM_KEYS.has(filter.specialism)) query = query.contains("adviserSpecialisms", [filter.specialism]);
    return query;
  };
  let { data, error } = await run(`${LISTING_COLUMNS}, ${BOOKING_COLUMN}`);
  if (error && isMissingColumn(error, BOOKING_COLUMN)) ({ data, error } = await run(LISTING_COLUMNS));
  if (error) {
    if (!listingColumnMissing(error)) console.error("[adviser-listing] Could not load advisers:", error.message);
    return [];
  }
  const cards = ((data ?? []) as unknown as ListingRow[]).map(toCard);
  const wanted = filter.region && REGION_KEYS.has(filter.region) && filter.region !== "uk" ? [filter.region] : [];
  return cards.filter((c) => coversRegion(c.regions, wanted)).sort((a, b) => a.name.localeCompare(b.name));
}


/** An organisation's own listing, for its Settings. supported is false until migration 083 runs. */
export async function loadOwnListing(organisationId: string): Promise<OwnListing> {
  const empty: OwnListing = { supported: false, status: null, specialisms: [], regions: [], bio: "", acceptingClients: true, bookingUrl: "", bookingSupported: false };
  const columns = "adviserListingStatus, adviserSpecialisms, adviserRegions, adviserBio, adviserAcceptingClients";
  const read = (cols: string) => getSupabaseAdmin().from("Organisation").select(cols).eq("id", organisationId).maybeSingle();
  let bookingSupported = true;
  let { data, error } = await read(`${columns}, ${BOOKING_COLUMN}`);
  if (error && isMissingColumn(error, BOOKING_COLUMN)) {
    bookingSupported = false;
    ({ data, error } = await read(columns));
  }
  if (error) {
    if (!listingColumnMissing(error)) console.error("[adviser-listing] Could not load listing:", error.message);
    return empty;
  }
  const row = (data ?? {}) as unknown as { adviserListingStatus?: string | null; adviserSpecialisms?: string[] | null; adviserRegions?: string[] | null; adviserBio?: string | null; adviserAcceptingClients?: boolean | null; adviserBookingUrl?: string | null };
  const status = ["pending", "approved", "rejected"].includes(String(row.adviserListingStatus)) ? (row.adviserListingStatus as ListingStatus) : null;
  return {
    supported: true,
    status,
    specialisms: (row.adviserSpecialisms ?? []).filter((k) => SPECIALISM_KEYS.has(k)) as SpecialismKey[],
    regions: (row.adviserRegions ?? []).filter((k) => REGION_KEYS.has(k)) as RegionKey[],
    bio: String(row.adviserBio ?? ""),
    acceptingClients: row.adviserAcceptingClients !== false,
    bookingUrl: String(row.adviserBookingUrl ?? ""),
    bookingSupported,
  };
}

/** Advisers who know this kind of grant, for the grant page. Empty when none match or before 083. */
export async function advisersForGrant(grant: { title?: string | null; sectors?: string[] | null; opportunityType?: string | null; description?: string | null; regions?: string[] | null }, limit = 3): Promise<{ specialisms: SpecialismKey[]; advisers: AdviserCard[] }> {
  const specialisms = specialismsForGrant(grant);
  if (specialisms.length === 0) return { specialisms, advisers: [] };
  const all = await listApprovedAdvisers();
  return { specialisms, advisers: rankAdvisersForGrant(all, specialisms, regionsForGrant(grant.regions), limit) };
}

