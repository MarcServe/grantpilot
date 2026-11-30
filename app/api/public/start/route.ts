import { NextResponse } from "next/server";
import { z } from "zod";
import { businessIsDescribed, cleanGuestBusiness, describeBusinessFromWebsite, findInstantMatches, GUEST_LOCATIONS } from "@/lib/instant-matches";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  website: z.string().trim().max(300).optional(),
  location: z.string().trim().max(60).optional(),
  business: z
    .object({ businessName: z.string().max(300).optional(), description: z.string().max(3000).optional(), sector: z.string().max(300).optional() })
    .optional(),
});

/**
 * A small brake on repeated use from one address. It is kept in memory, so it holds per server
 * instance only: enough to stop a loop, not a determined abuser.
 */
const WINDOW_MS = 60 * 60_000;
const MAX_PER_WINDOW = 6;
const recent = new Map<string, number[]>();

function allowed(key: string): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(key, hits);
    return false;
  }
  hits.push(now);
  recent.set(key, hits);
  if (recent.size > 5000) for (const [address, times] of recent) if (times.every((time) => now - time >= WINDOW_MS)) recent.delete(address);
  return true;
}

function cleanWebsite(raw: string | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value.replace(/^http:/i, "https:") : `https://${value}`);
    if (!/\.[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.origin + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return null;
  }
}

/** Instant matches for a visitor with no account. Nothing is stored. */
export async function POST(req: Request): Promise<NextResponse> {
  const address = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  if (!allowed(address)) {
    return NextResponse.json({ error: "You've run a few searches already. Create a free account to keep going." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Check the details and try again." }, { status: 400 });

  const location = parsed.data.location && (parsed.data.location in GUEST_LOCATIONS || parsed.data.location === "Nigeria" || parsed.data.location === "Other") ? parsed.data.location : "United Kingdom";
  const website = cleanWebsite(parsed.data.website);
  let business = cleanGuestBusiness(parsed.data.business);

  try {
    if (!businessIsDescribed(business)) {
      if (!website) return NextResponse.json({ needsDetails: true }, { headers: { "Cache-Control": "no-store" } });
      const read = await describeBusinessFromWebsite(website).catch(() => null);
      // The site could not be read, or says too little: ask three questions instead.
      if (!read) return NextResponse.json({ needsDetails: true, website }, { headers: { "Cache-Control": "no-store" } });
      business = read;
    }
    const matches = await findInstantMatches(business, location);
    return NextResponse.json({ website, location, business, matches }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[PUBLIC_START]", error);
    return NextResponse.json({ error: "We could not finish the search just now. Please try again." }, { status: 500 });
  }
}
