-- Invite a client to their own workspace. The adviser's client profile moves into the client's
-- account and the adviser stays on as an ADVISER: able to prepare and review, not to submit,
-- approve, pay or manage people. The client can remove the adviser at any time.

-- 1. The adviser role.
ALTER TYPE "OrgRole" ADD VALUE IF NOT EXISTS 'ADVISER';

-- 2. Invites. Only a hash of the link's token is stored.
CREATE TABLE IF NOT EXISTS "ClientInvite" (
  "id"                      text PRIMARY KEY DEFAULT generate_cuid(),
  "profileId"               text NOT NULL REFERENCES "BusinessProfile"("id") ON DELETE CASCADE,
  "organisationId"          text NOT NULL,
  "invitedById"             text,
  "email"                   text NOT NULL,
  "adviserName"             text,
  "note"                    text,
  "tokenHash"               text NOT NULL UNIQUE,
  "status"                  text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'accepted', 'revoked', 'expired')),
  "expiresAt"               timestamptz NOT NULL,
  "acceptedAt"              timestamptz,
  "acceptedOrganisationId"  text,
  "createdAt"               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ClientInvite_profileId_idx" ON "ClientInvite" ("profileId");
CREATE INDEX IF NOT EXISTS "ClientInvite_organisationId_idx" ON "ClientInvite" ("organisationId");
ALTER TABLE "ClientInvite" ENABLE ROW LEVEL SECURITY;

-- 3. Accepting, all or nothing: move the profile and every row that belongs to it into the
--    client's account, keep the adviser as ADVISER, and close the invite.
--    Every table with both an organisation column and a profile column is moved, in either
--    naming style, so a table added later is not left behind.
CREATE OR REPLACE FUNCTION accept_client_invite(p_invite_id text, p_client_org text, p_adviser_user text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inv "ClientInvite"%ROWTYPE;
  r record;
  moved integer := 0;
  n integer;
BEGIN
  SELECT * INTO inv FROM "ClientInvite" WHERE "id" = p_invite_id FOR UPDATE;
  IF NOT FOUND OR inv."status" <> 'pending' OR inv."expiresAt" < now() THEN
    RAISE EXCEPTION 'invite_not_usable';
  END IF;
  IF inv."organisationId" = p_client_org THEN
    RAISE EXCEPTION 'same_organisation';
  END IF;

  FOR r IN
    SELECT o.table_name, o.column_name AS org_col, p.column_name AS profile_col
    FROM information_schema.columns o
    JOIN information_schema.columns p ON p.table_schema = o.table_schema AND p.table_name = o.table_name
    JOIN information_schema.tables t ON t.table_schema = o.table_schema AND t.table_name = o.table_name AND t.table_type = 'BASE TABLE'
    WHERE o.table_schema = 'public'
      AND o.column_name IN ('organisationId', 'organisation_id')
      AND p.column_name IN ('profileId', 'profile_id')
      AND o.table_name NOT IN ('BusinessProfile', 'ClientInvite')
  LOOP
    EXECUTE format('UPDATE %I SET %I = $1 WHERE %I::text = $2 AND %I::text = $3', r.table_name, r.org_col, r.profile_col, r.org_col)
      USING p_client_org, inv."profileId", inv."organisationId";
    GET DIAGNOSTICS n = ROW_COUNT;
    moved := moved + n;
  END LOOP;

  UPDATE "BusinessProfile" SET "organisationId" = p_client_org, "isClient" = false
  WHERE "id" = inv."profileId" AND "organisationId" = inv."organisationId";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  IF p_adviser_user IS NOT NULL THEN
    INSERT INTO "OrganisationMember" ("id", "userId", "organisationId", "role")
    VALUES ('member-' || p_adviser_user || '-' || p_client_org, p_adviser_user, p_client_org, 'ADVISER')
    ON CONFLICT ("userId", "organisationId") DO NOTHING;
  END IF;

  UPDATE "ClientInvite" SET "status" = 'accepted', "acceptedAt" = now(), "acceptedOrganisationId" = p_client_org WHERE "id" = inv."id";
  UPDATE "ClientInvite" SET "status" = 'revoked' WHERE "profileId" = inv."profileId" AND "id" <> inv."id" AND "status" = 'pending';

  RETURN jsonb_build_object('profileId', inv."profileId", 'rowsMoved', moved);
END;
$$;

REVOKE ALL ON FUNCTION accept_client_invite(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION accept_client_invite(text, text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION accept_client_invite(text, text, text) TO service_role;
