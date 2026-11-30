-- Trust fields for grants.
--   deadlineType     'fixed' or 'rolling'. 'rolling' means the funder's own page says the
--                    scheme is open all year, so a missing deadline is correct.
--   deadlineEvidence the sentence on the funder's page the deadline or rolling status came from.
--   funderSiteHost   the host confirmed as the funder's own website by reading the page.
--                    Only links on this host (or a recognised public-sector domain) are opened
--                    for users.
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "deadlineType" text;
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "deadlineEvidence" text;
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "funderSiteHost" text;
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "funderSiteVerifiedAt" timestamptz;
