"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { parseBookingLink } from "@/lib/booking-links";
import { BOOKING_URL_KEY, saveSiteSetting } from "@/lib/site-settings";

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
