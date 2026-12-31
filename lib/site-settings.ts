import { unstable_cache, updateTag } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase";
import { bookingLinkOrNull } from "@/lib/booking-links";

/**
 * Settings for GrantsCopilot as a whole, set in /admin/site-settings (table "SiteSetting",
 * migration 087). Not the advisers' own links: those are on each adviser's listing.
 */

export const SITE_SETTINGS_TAG = "site-settings";
export const BOOKING_URL_KEY = "bookingUrl";

const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

/** The stored value, or null when unset or before migration 087 runs. */
async function readSetting(key: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin().from("SiteSetting").select("value").eq("key", key).maybeSingle();
  if (error) {
    if (!MISSING_TABLE.has(String(error.code))) console.error("[site-settings] read", key, error.message);
    return null;
  }
  return (data?.value as string | null) ?? null;
}

const cachedSetting = unstable_cache(readSetting, ["site-setting"], { tags: [SITE_SETTINGS_TAG], revalidate: 3600 });

/**
 * GrantsCopilot's own booking or meeting link: the admin setting first, then NEXT_PUBLIC_BOOKING_URL.
 * Empty when neither is an accepted link, so "Book a call" falls back to the call request form.
 */
export async function getSiteBookingUrl(): Promise<string> {
  const stored = await cachedSetting(BOOKING_URL_KEY).catch(() => null);
  return bookingLinkOrNull(stored)?.url ?? bookingLinkOrNull(process.env.NEXT_PUBLIC_BOOKING_URL)?.url ?? "";
}

/** For the admin page: what's saved (uncached), and whether the table exists yet. */
export async function loadSiteBookingSetting(): Promise<{ supported: boolean; value: string; updatedAt: string | null; envFallback: string }> {
  const { data, error } = await getSupabaseAdmin().from("SiteSetting").select("value, updatedAt").eq("key", BOOKING_URL_KEY).maybeSingle();
  const envFallback = bookingLinkOrNull(process.env.NEXT_PUBLIC_BOOKING_URL)?.url ?? "";
  if (error) return { supported: !MISSING_TABLE.has(String(error.code)), value: "", updatedAt: null, envFallback };
  return { supported: true, value: String(data?.value ?? ""), updatedAt: (data?.updatedAt as string | null) ?? null, envFallback };
}

/** Saves (or clears, with null) a setting, then expires the cached value. Call from a server action. */
export async function saveSiteSetting(key: string, value: string | null, updatedBy: string): Promise<{ error?: string }> {
  const { error } = await getSupabaseAdmin()
    .from("SiteSetting")
    .upsert({ key, value, updatedBy, updatedAt: new Date().toISOString() }, { onConflict: "key" });
  if (error) return { error: MISSING_TABLE.has(String(error.code)) ? "Run migration 087 first." : error.message };
  updateTag(SITE_SETTINGS_TAG);
  return {};
}
