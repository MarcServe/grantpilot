-- Team access for adviser, incubator and partner accounts: invite colleagues, and assign each
-- client to one of them.
CREATE TABLE IF NOT EXISTS "TeamInvite" (
  "id"              text PRIMARY KEY DEFAULT generate_cuid(),
  "organisationId"  text NOT NULL REFERENCES "Organisation"("id") ON DELETE CASCADE,
  "invitedById"     text,
  "email"           text NOT NULL,
  "role"            text NOT NULL DEFAULT 'MEMBER' CHECK ("role" IN ('MEMBER', 'ADMIN')),
  "tokenHash"       text NOT NULL UNIQUE,
  "status"          text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'accepted', 'revoked', 'expired')),
  "expiresAt"       timestamptz NOT NULL,
  "acceptedAt"      timestamptz,
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "TeamInvite_organisationId_idx" ON "TeamInvite" ("organisationId");
ALTER TABLE "TeamInvite" ENABLE ROW LEVEL SECURITY;

-- The colleague a client is assigned to (a User id), kept with the adviser's notes on that client.
ALTER TABLE adviser_clients ADD COLUMN IF NOT EXISTS assigned_user_id text;
