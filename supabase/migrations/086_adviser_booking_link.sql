-- An adviser's own booking or meeting link (Calendly, Google Calendar, Google Meet, Microsoft
-- Bookings, Teams, Zoom and similar), shown as "Book a call" on their listing. The app only
-- accepts links from known booking and meeting hosts.
ALTER TABLE "Organisation"
  ADD COLUMN IF NOT EXISTS "adviserBookingUrl" text;
