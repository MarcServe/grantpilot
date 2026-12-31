import { unstable_cache, updateTag } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase";
import { bookingLinkOrNull } from "@/lib/booking-links";

/**
 * Settings for GrantsCopilot as a whole, set in /admin/site-settings (table "SiteSetting",
 * migration 087). Not the advisers' own links: those are on each adviser's listing.
 */

export const SITE_SETTINGS_TAG = "site-settings";
export const BOOKING_URL_KEY = "bookingUrl";
/** Extra addresses (comma-separated) that get the "Call booking started" heads-up, e.g. the default adviser. */
export const CALL_NOTIFY_KEY = "callNotifyEmails";
export const MAX_CALL_NOTIFY_EMAILS = 5;

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

/** Tidies a typed list of addresses: commas, semicolons or new lines between them; duplicates dropped. */
export function parseEmailList(raw: string | null | undefined): { emails: string[] } | { error: string } {
  const emails = [...new Set(String(raw ?? "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = emails.find((e) => !EMAIL.test(e) || e.length > 200);
  if (bad) return { error: `"${bad}" isn't an email address.` };
  if (emails.length > MAX_CALL_NOTIFY_EMAILS) return { error: `Add up to ${MAX_CALL_NOTIFY_EMAILS} addresses.` };
  return { emails };
}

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

/** Extra recipients for the "Call booking started" heads-up; empty when none are set. */
export async function getCallNotifyEmails(): Promise<string[]> {
  const parsed = parseEmailList(await readSetting(CALL_NOTIFY_KEY).catch(() => null));
  return "emails" in parsed ? parsed.emails : [];
}

/** For the admin page: the saved heads-up recipients (uncached). */
export async function loadCallNotifySetting(): Promise<string> {
  const { data } = await getSupabaseAdmin().from("SiteSetting").select("value").eq("key", CALL_NOTIFY_KEY).maybeSingle();
  return String(data?.value ?? "");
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
