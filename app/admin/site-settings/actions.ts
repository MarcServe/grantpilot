"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { parseBookingLink } from "@/lib/booking-links";
import { BOOKING_URL_KEY, CALL_NOTIFY_KEY, parseEmailList, saveSiteSetting } from "@/lib/site-settings";

/** Saves GrantsCopilot's own booking or meeting link; an empty value clears it. */
export async function saveSiteBookingUrl(raw: string): Promise<{ error?: string; url?: string }> {
  if (!(await isAdmin())) return { error: "Only GrantsCopilot admins can do this." };
  const parsed = parseBookingLink(raw);
  if ("error" in parsed) return { error: parsed.error };
  const user = await getCurrentUser();
  const saved = await saveSiteSetting(BOOKING_URL_KEY, parsed.link?.url ?? null, String(user?.email ?? "admin"));
  if (saved.error) return { error: saved.error };
  for (const path of ["/reduce-risk", "/navigate-complexity", "/admin/site-settings"]) revalidatePath(path);
  return { url: parsed.link?.url ?? "" };
}

/** Saves the extra addresses that get the "Call booking started" heads-up; empty clears them. */
export async function saveCallNotifyEmails(raw: string): Promise<{ error?: string; emails?: string[] }> {
  if (!(await isAdmin())) return { error: "Only GrantsCopilot admins can do this." };
  const parsed = parseEmailList(raw);
  if ("error" in parsed) return { error: parsed.error };
  const user = await getCurrentUser();
  const saved = await saveSiteSetting(CALL_NOTIFY_KEY, parsed.emails.length ? parsed.emails.join(", ") : null, String(user?.email ?? "admin"));
  if (saved.error) return { error: saved.error };
  revalidatePath("/admin/site-settings");
  return { emails: parsed.emails };
}
