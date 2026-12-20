-- Adviser listings: an adviser, incubator or partner account (Organisation.type = AGENCY) lists the
-- grant areas and regions it helps with. Only listings GrantsCopilot approves show to businesses.
ALTER TABLE "Organisation"
  ADD COLUMN IF NOT EXISTS "adviserListingStatus" text,
  ADD COLUMN IF NOT EXISTS "adviserSpecialisms" text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "adviserRegions" text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "adviserBio" text,
  ADD COLUMN IF NOT EXISTS "adviserAcceptingClients" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "adviserListingReviewedAt" timestamptz;

-- null = never sent for approval; pending, approved or rejected after that.
ALTER TABLE "Organisation" DROP CONSTRAINT IF EXISTS "Organisation_adviserListingStatus_check";
ALTER TABLE "Organisation" ADD CONSTRAINT "Organisation_adviserListingStatus_check"
  CHECK ("adviserListingStatus" IS NULL OR "adviserListingStatus" IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS "Organisation_adviserListingStatus_idx" ON "Organisation" ("adviserListingStatus") WHERE "adviserListingStatus" IS NOT NULL;
