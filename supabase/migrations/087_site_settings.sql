-- Settings for GrantsCopilot as a whole, changed by admins in /admin/site-settings.
-- First use: "bookingUrl", GrantsCopilot's own booking or meeting link for "Book a call"
-- (Reduce risk page, Help desk tile). Only the service role reads and writes it.
CREATE TABLE IF NOT EXISTS "SiteSetting" (
  "key"         text PRIMARY KEY,
  "value"       text,
  "updatedBy"   text,
  "updatedAt"   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE "SiteSetting" ENABLE ROW LEVEL SECURITY;
