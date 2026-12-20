-- Client profiles: an adviser, accelerator or partner keeps a business profile for each client
-- they check, so matching, fit checks and applications work for that client.
--   isClient         true for a client's profile, held in the adviser's account. Client profiles
--                    have their own allowance and never send the adviser match digests.
--   businessCheckId  the client check the profile was created from.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "isClient" boolean NOT NULL DEFAULT false;
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "businessCheckId" text;
CREATE INDEX IF NOT EXISTS "BusinessProfile_organisationId_isClient_idx" ON "BusinessProfile" ("organisationId", "isClient");
