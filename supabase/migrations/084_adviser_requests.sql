-- A business asks a listed adviser for help. The adviser accepts (and joins the business's
-- workspace as an ADVISER) or declines. Unanswered requests expire after 7 days, with a reminder
-- to the adviser on day 3. Accepted rows are the record of clients each adviser won through
-- GrantsCopilot, for commission later.
CREATE TABLE IF NOT EXISTS "AdviserRequest" (
  "id"                     text PRIMARY KEY DEFAULT generate_cuid(),
  "organisationId"         text NOT NULL REFERENCES "Organisation"("id") ON DELETE CASCADE,
  "profileId"              text REFERENCES "BusinessProfile"("id") ON DELETE SET NULL,
  "adviserOrganisationId"  text NOT NULL REFERENCES "Organisation"("id") ON DELETE CASCADE,
  "grantId"                text REFERENCES "Grant"("id") ON DELETE SET NULL,
  "requestedById"          text,
  "message"                text NOT NULL,
  "status"                 text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
  "declineReason"          text,
  "respondedById"          text,
  "respondedAt"            timestamptz,
  "reminderSentAt"         timestamptz,
  "expiresAt"              timestamptz NOT NULL,
  "createdAt"              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "AdviserRequest_organisationId_idx" ON "AdviserRequest" ("organisationId");
CREATE INDEX IF NOT EXISTS "AdviserRequest_adviserOrganisationId_idx" ON "AdviserRequest" ("adviserOrganisationId", "status");
CREATE INDEX IF NOT EXISTS "AdviserRequest_pending_idx" ON "AdviserRequest" ("expiresAt") WHERE "status" = 'pending';
-- One open request from a business to the same adviser at a time.
CREATE UNIQUE INDEX IF NOT EXISTS "AdviserRequest_one_open_idx" ON "AdviserRequest" ("organisationId", "adviserOrganisationId") WHERE "status" = 'pending';
ALTER TABLE "AdviserRequest" ENABLE ROW LEVEL SECURITY;
