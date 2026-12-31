import assert from "node:assert/strict";
import { normaliseWebsite } from "@/components/marketing/book-call-form";
import { bookingActionLabel, bookingHref, bookingLinkOrNull, parseBookingLink } from "@/lib/booking-links";

assert.equal(normaliseWebsite("yourbusiness.co.uk"), "https://yourbusiness.co.uk/");
assert.equal(normaliseWebsite("  http://example.com/about "), "http://example.com/about");
assert.equal(normaliseWebsite(""), null);
assert.equal(normaliseWebsite("not a site"), null, "spaces aren't a website");
assert.equal(normaliseWebsite("localhost"), null, "needs a real domain");
console.log("website: ok");

const ok = (raw: string) => {
  const parsed = parseBookingLink(raw);
  assert.ok("link" in parsed && parsed.link, `accepts ${raw}`);
  return parsed.link!;
};
const bad = (raw: string, why: RegExp) => {
  const parsed = parseBookingLink(raw);
  assert.ok("error" in parsed, `refuses ${raw}`);
  assert.match(parsed.error, why);
};
assert.equal(ok("https://calendly.com/sam-adviser/30min").provider, "calendly");
assert.equal(ok("calendly.com/sam-adviser").url, "https://calendly.com/sam-adviser", "https:// added");
assert.equal(ok("https://calendar.app.google/AbCdEf123").provider, "google_booking");
assert.equal(ok("https://calendar.google.com/calendar/appointments/schedules/AcZ").provider, "google_booking");
assert.equal(ok("https://meet.google.com/abc-defg-hij").kind, "meeting");
assert.equal(ok("https://outlook.office.com/bookwithme/user/abc@x.com").provider, "microsoft_bookings");
assert.equal(ok("https://outlook.office365.com/owa/calendar/Adviser@x.onmicrosoft.com/bookings/").provider, "microsoft_bookings");
assert.equal(ok("https://teams.microsoft.com/l/meetup-join/19%3ameeting_x").provider, "teams");
assert.equal(ok("https://us02web.zoom.us/j/123456789").provider, "zoom", "zoom subdomains");
assert.equal(ok("https://calendly.com/sam#top").url, "https://calendly.com/sam", "fragment dropped");
assert.deepEqual(parseBookingLink("  "), { link: null }, "empty clears it");
bad("http://calendly.com/sam", /https/);
bad("https://calendly.com/", /home page/);
bad("https://evil.example.com/calendly.com/sam", /booking or meeting link/);
bad("https://calendly.com.evil.example/sam", /booking or meeting link/);
bad("https://outlook.office.com/mail/inbox", /booking or meeting link/, );
bad("https://user:pw@calendly.com/sam", /username/);
bad("javascript:alert(1)", /https|full link/);
assert.equal(bookingLinkOrNull("https://evil.example/x"), null);
console.log("booking links: ok");

const calendly = ok("https://calendly.com/sam/30min?hide_gdpr_banner=1");
assert.equal(bookingHref(calendly, "https://a.co.uk/"), "https://calendly.com/sam/30min?hide_gdpr_banner=1&a1=https%3A%2F%2Fa.co.uk%2F");
const meet = ok("https://meet.google.com/abc-defg-hij");
assert.equal(bookingHref(meet, "https://a.co.uk/"), meet.url, "only Calendly takes a pre-filled answer");
assert.equal(bookingActionLabel(calendly), "Book a call");
assert.equal(bookingActionLabel(meet), "Meet on Google Meet");
console.log("booking hrefs: ok");
