-- The business's own funding terms, used to screen the money areas of a grant's fit.
-- Until this migration runs, the app stores both values in the readiness metadata kept with
-- fundingDetails (see lib/profile-readiness-compat.ts), so nothing is lost.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "fundingNeededBy" TEXT;
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "personalGuarantee" TEXT;
