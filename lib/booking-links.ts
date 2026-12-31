/**
 * Advisers' own booking and meeting links: Calendly, Google Calendar booking pages, Google Meet,
 * Microsoft Bookings, Teams, Zoom and a few other booking tools. Only these known hosts are
 * accepted, over https, so a listing can't send businesses to an unknown site.
 */

export type BookingProvider = "calendly" | "cal" | "google_booking" | "google_meet" | "microsoft_bookings" | "teams" | "zoom" | "hubspot" | "tidycal" | "savvycal";

export type BookingLink = {
  url: string;
  provider: BookingProvider;
  /** "booking": the person picks a time. "meeting": a fixed room to join at an agreed time. */
  kind: "booking" | "meeting";
  name: string;
};

const PROVIDERS: Array<{ provider: BookingProvider; name: string; kind: BookingLink["kind"]; hosts: string[]; path?: RegExp }> = [
  { provider: "calendly", name: "Calendly", kind: "booking", hosts: ["calendly.com"] },
  { provider: "cal", name: "Cal.com", kind: "booking", hosts: ["cal.com"] },
  { provider: "google_booking", name: "Google Calendar", kind: "booking", hosts: ["calendar.app.google"] },
  { provider: "google_booking", name: "Google Calendar", kind: "booking", hosts: ["calendar.google.com"], path: /^\/calendar\/(u\/\d+\/)?appointments\// },
  { provider: "google_meet", name: "Google Meet", kind: "meeting", hosts: ["meet.google.com"] },
  { provider: "microsoft_bookings", name: "Microsoft Bookings", kind: "booking", hosts: ["outlook.office.com", "outlook.office365.com", "outlook.live.com"], path: /^\/(bookwithme|book|bookings|owa\/calendar)\// },
  { provider: "microsoft_bookings", name: "Microsoft Bookings", kind: "booking", hosts: ["book.ms"] },
  { provider: "teams", name: "Microsoft Teams", kind: "meeting", hosts: ["teams.microsoft.com", "teams.live.com"] },
  { provider: "zoom", name: "Zoom", kind: "meeting", hosts: ["zoom.us", "zoom.com"] },
  { provider: "hubspot", name: "HubSpot Meetings", kind: "booking", hosts: ["meetings.hubspot.com", "meetings-eu1.hubspot.com"] },
  { provider: "tidycal", name: "TidyCal", kind: "booking", hosts: ["tidycal.com"] },
  { provider: "savvycal", name: "SavvyCal", kind: "booking", hosts: ["savvycal.com"] },
];

export const BOOKING_PROVIDER_NAMES = "Calendly, Google Calendar, Google Meet, Microsoft Bookings, Teams, Zoom, Cal.com, HubSpot, TidyCal or SavvyCal";

function hostMatches(host: string, allowed: string): boolean {
  return host === allowed || host.endsWith(`.${allowed}`);
}

/** A known booking or meeting link, cleaned; or an error to show. Empty input clears the link. */
export function parseBookingLink(raw: string | null | undefined): { link: BookingLink | null } | { error: string } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { link: null };
  if (trimmed.length > 500) return { error: "That link is too long." };
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return { error: "Enter a full link, for example https://calendly.com/your-name." };
  }
  if (url.protocol !== "https:") return { error: "Use an https:// link." };
  if (url.username || url.password) return { error: "Enter the link without a username or password." };
  const host = url.hostname.toLowerCase();
  for (const p of PROVIDERS) {
    if (!p.hosts.some((h) => hostMatches(host, h))) continue;
    if (p.path && !p.path.test(url.pathname)) continue;
    if (url.pathname === "/" || url.pathname === "") return { error: `That's the ${p.name} home page. Paste your own booking or meeting link.` };
    url.hash = "";
    return { link: { url: url.toString(), provider: p.provider, kind: p.kind, name: p.name } };
  }
  return { error: `Use a booking or meeting link from ${BOOKING_PROVIDER_NAMES}.` };
}

/** A stored link, re-checked before it's shown; null when it's missing or no longer accepted. */
export function bookingLinkOrNull(raw: string | null | undefined): BookingLink | null {
  const parsed = parseBookingLink(raw);
  return "link" in parsed ? parsed.link : null;
}

/** Where to send someone, with their website pre-filled where the tool supports it (Calendly's first question). */
export function bookingHref(link: BookingLink, website?: string | null): string {
  if (!website || link.provider !== "calendly") return link.url;
  const url = new URL(link.url);
  url.searchParams.set("a1", website);
  return url.toString();
}

/** Button text for a link. */
export function bookingActionLabel(link: BookingLink): string {
  return link.kind === "booking" ? "Book a call" : `Meet on ${link.name}`;
}
