import { parseBookingLink } from "@/lib/booking-links";
/**
 * Adviser listings (no server imports, so client components can use it): the grant areas and regions an adviser, incubator or partner account helps with.
 * Businesses only ever see listings an admin has approved and that are accepting clients.
 */

export type ListingStatus = "pending" | "approved" | "rejected" | null;

/** The grant areas advisers can say they specialise in. The keywords match a grant's title, sectors and type. */
export const SPECIALISMS = [
  { key: "innovation", label: "R&D and innovation", keywords: ["innovat", "r&d", "research", "feasibility", "prototype", "smart", "innovate uk", "technology"] },
  { key: "net_zero", label: "Net zero and energy", keywords: ["net zero", "net-zero", "energy", "carbon", "decarbon", "climate", "green", "sustainab", "renewable", "environment", "low carbon"] },
  { key: "export", label: "Export and international trade", keywords: ["export", "international", "trade", "overseas", "global"] },
  { key: "digital", label: "Digital and tech adoption", keywords: ["digital", "software", "ai ", "artificial intelligence", "cyber", "data", "tech adoption", "automation"] },
  { key: "creative", label: "Creative industries and culture", keywords: ["creative", "arts", "culture", "film", "music", "heritage", "games", "media"] },
  { key: "manufacturing", label: "Manufacturing and engineering", keywords: ["manufactur", "engineering", "industrial", "production", "made smarter"] },
  { key: "skills", label: "Hiring, skills and training", keywords: ["skills", "training", "apprentice", "employ", "hiring", "recruit", "kickstart", "workforce"] },
  { key: "capital", label: "Equipment, property and growth capital", keywords: ["capital", "equipment", "machinery", "premises", "property", "growth", "expansion", "investment"] },
  { key: "start_up", label: "Start-ups and early-stage", keywords: ["start-up", "startup", "start up", "new business", "early stage", "early-stage", "enterprise", "founder"] },
  { key: "community", label: "Community, social enterprise and charity", keywords: ["community", "social enterprise", "charity", "voluntary", "lottery", "social impact"] },
  { key: "agriculture", label: "Farming, food and rural", keywords: ["farm", "agricultur", "food", "rural", "forestry", "fisher", "horticultur"] },
  { key: "health", label: "Health and life sciences", keywords: ["health", "life science", "medical", "biotech", "wellbeing", "healthcare", "social care"] },
] as const;

export type SpecialismKey = (typeof SPECIALISMS)[number]["key"];

/** Where an adviser works. "uk" means anywhere in the UK. */
export const ADVISER_REGIONS = [
  { key: "uk", label: "Anywhere in the UK" },
  { key: "london", label: "London" },
  { key: "south_east", label: "South East" },
  { key: "south_west", label: "South West" },
  { key: "east", label: "East of England" },
  { key: "east_midlands", label: "East Midlands" },
  { key: "west_midlands", label: "West Midlands" },
  { key: "yorkshire", label: "Yorkshire and the Humber" },
  { key: "north_west", label: "North West" },
  { key: "north_east", label: "North East" },
  { key: "scotland", label: "Scotland" },
  { key: "wales", label: "Wales" },
  { key: "northern_ireland", label: "Northern Ireland" },
] as const;

export type RegionKey = (typeof ADVISER_REGIONS)[number]["key"];

export const MAX_BIO = 600;
export const MAX_SPECIALISMS = 5;

const SPECIALISM_KEYS = new Set<string>(SPECIALISMS.map((s) => s.key));
const REGION_KEYS = new Set<string>(ADVISER_REGIONS.map((r) => r.key));

export function specialismLabel(key: string): string {
  return SPECIALISMS.find((s) => s.key === key)?.label ?? key;
}

export function regionLabel(key: string): string {
  return ADVISER_REGIONS.find((r) => r.key === key)?.label ?? key;
}

export type ListingInput = { specialisms: unknown; regions: unknown; bio: unknown; acceptingClients: unknown; bookingUrl?: unknown };
export type CleanListing = { specialisms: SpecialismKey[]; regions: RegionKey[]; bio: string | null; acceptingClients: boolean; bookingUrl: string | null };

/** Check and tidy a listing as submitted. Returns the problem to show, or the clean listing. */
export function cleanListing(input: ListingInput): { error: string } | { listing: CleanListing } {
  const specialisms = [...new Set((Array.isArray(input.specialisms) ? input.specialisms : []).map(String))].filter((k) => SPECIALISM_KEYS.has(k)) as SpecialismKey[];
  const regions = [...new Set((Array.isArray(input.regions) ? input.regions : []).map(String))].filter((k) => REGION_KEYS.has(k)) as RegionKey[];
  const bio = String(input.bio ?? "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (specialisms.length === 0) return { error: "Choose at least one grant area you help with." };
  if (specialisms.length > MAX_SPECIALISMS) return { error: `Choose up to ${MAX_SPECIALISMS} grant areas, the ones you’re strongest in.` };
  if (regions.length === 0) return { error: "Choose where you work." };
  if (bio.length < 40) return { error: "Write a short description of how you help (at least 40 characters)." };
  if (bio.length > MAX_BIO) return { error: `Keep your description under ${MAX_BIO} characters.` };
  const booking = parseBookingLink(typeof input.bookingUrl === "string" ? input.bookingUrl : "");
  if ("error" in booking) return { error: booking.error };
  // "Anywhere in the UK" already covers every region.
  const tidyRegions = regions.includes("uk") ? (["uk"] as RegionKey[]) : regions;
  return { listing: { specialisms, regions: tidyRegions, bio, acceptingClients: input.acceptingClients !== false, bookingUrl: booking.link?.url ?? null } };
}

/** The grant areas a grant falls in, from its title, sectors, type and summary. */
export function specialismsForGrant(grant: { title?: string | null; sectors?: string[] | null; opportunityType?: string | null; description?: string | null }): SpecialismKey[] {
  const strong = ` ${[grant.title, ...(grant.sectors ?? []), grant.opportunityType].filter(Boolean).join(" ")} `.toLowerCase();
  const weak = ` ${String(grant.description ?? "").slice(0, 1500)} `.toLowerCase();
  const scored = SPECIALISMS.map((s) => {
    const strongHits = s.keywords.filter((k) => strong.includes(k)).length;
    const weakHits = s.keywords.filter((k) => weak.includes(k)).length;
    return { key: s.key, score: strongHits * 3 + weakHits };
  }).filter((s) => s.score >= 2);
  return scored.sort((a, b) => b.score - a.score).slice(0, 3).map((s) => s.key);
}

const REGION_WORDS: Record<Exclude<RegionKey, "uk">, string[]> = {
  london: ["london"],
  south_east: ["south east", "south-east", "kent", "surrey", "sussex", "hampshire", "oxford", "berkshire", "buckingham"],
  south_west: ["south west", "south-west", "cornwall", "devon", "bristol", "somerset", "dorset", "gloucester", "wiltshire"],
  east: ["east of england", "norfolk", "suffolk", "essex", "cambridge", "hertford", "bedford"],
  east_midlands: ["east midlands", "nottingham", "leicester", "derby", "lincoln", "northampton"],
  west_midlands: ["west midlands", "birmingham", "coventry", "wolverhampton", "stoke", "staffordshire", "worcester", "warwick"],
  yorkshire: ["yorkshire", "leeds", "sheffield", "bradford", "hull", "york"],
  north_west: ["north west", "north-west", "manchester", "liverpool", "lancashire", "cheshire", "cumbria"],
  north_east: ["north east", "north-east", "newcastle", "sunderland", "durham", "tees", "northumberland"],
  scotland: ["scotland", "scottish", "glasgow", "edinburgh", "aberdeen", "dundee"],
  wales: ["wales", "welsh", "cardiff", "swansea"],
  northern_ireland: ["northern ireland", "belfast"],
};

/** The adviser regions a grant's own regions point at; empty for UK-wide or unknown. */
export function regionsForGrant(regions: string[] | null | undefined): RegionKey[] {
  const text = (regions ?? []).join(" | ").toLowerCase();
  if (!text) return [];
  return (Object.keys(REGION_WORDS) as Array<Exclude<RegionKey, "uk">>).filter((key) => REGION_WORDS[key].some((w) => text.includes(w)));
}

export type AdviserCard = {
  organisationId: string;
  name: string;
  logoUrl: string | null;
  bio: string;
  specialisms: SpecialismKey[];
  regions: RegionKey[];
  /** Their own booking or meeting link, already checked against the known hosts; null when none. */
  bookingUrl: string | null;
};

/** Whether an adviser covers a place: "uk" advisers cover everywhere, and no filter matches all. */
export function coversRegion(regions: readonly string[], wanted: readonly string[]): boolean {
  if (wanted.length === 0 || regions.includes("uk")) return true;
  return wanted.some((r) => regions.includes(r));
}

/**
 * Rank advisers for a grant: more shared grant areas first, then those covering the grant's region,
 * then by name so the order is stable. Advisers sharing no grant area are left out.
 */
export function rankAdvisersForGrant(advisers: AdviserCard[], grantSpecialisms: readonly string[], grantRegions: readonly string[], limit = 3): AdviserCard[] {
  if (grantSpecialisms.length === 0) return [];
  return advisers
    .map((a) => ({
      a,
      shared: a.specialisms.filter((s) => grantSpecialisms.includes(s)).length,
      local: grantRegions.length > 0 && grantRegions.some((r) => a.regions.includes(r as RegionKey)) ? 1 : 0,
      covers: coversRegion(a.regions, grantRegions),
    }))
    .filter((x) => x.shared > 0 && x.covers)
    .sort((x, y) => y.shared - x.shared || y.local - x.local || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map((x) => x.a);
}

export type OwnListing = {
  supported: boolean;
  status: ListingStatus;
  specialisms: SpecialismKey[];
  regions: RegionKey[];
  bio: string;
  acceptingClients: boolean;
  bookingUrl: string;
  /** False until migration 086 adds the booking link column. */
  bookingSupported: boolean;
};

/**
 * The status after an adviser saves. A first save or a save after rejection sends it for approval;
 * an approved listing stays approved (approval vets the adviser, and an admin can take it down).
 */
export function statusAfterSave(current: ListingStatus): Exclude<ListingStatus, null | "rejected"> {
  return current === "approved" ? "approved" : "pending";
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The email an adviser gets when GrantsCopilot approves or declines its listing. */
export function listingDecisionEmail(input: { decision: "approved" | "rejected"; adviserName: string; reason?: string | null; appUrl: string }): { subject: string; html: string } {
  const settings = `${input.appUrl.replace(/\/$/, "")}/settings`;
  const reason = input.reason?.trim();
  const paragraphs =
    input.decision === "approved"
      ? [
          `Good news: ${input.adviserName} is now listed on GrantsCopilot.`,
          "Businesses can find you on Find an adviser, and grant pages in your areas suggest you to the businesses looking at them.",
          "You can change your grant areas, regions and description, or pause your listing, in Settings at any time.",
        ]
      : [
          `We haven’t been able to list ${input.adviserName} on GrantsCopilot yet.`,
          ...(reason ? [`Our note: “${reason}”`] : []),
          "You can update your listing in Settings and send it again, or reply to this email to talk to us.",
        ];
  const subject = input.decision === "approved" ? "Your GrantsCopilot adviser listing is live" : "About your GrantsCopilot adviser listing";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#071a3a;max-width:560px">
${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
<p><a href="${escapeHtml(settings)}" style="display:inline-block;background:#2167e8;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">Open your listing</a></p>
</div>`;
  return { subject, html };
}
