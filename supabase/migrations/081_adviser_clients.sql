-- An adviser's own notes on each client: a cohort (e.g. "Spring 2027 accelerator") and a private
-- note. Keyed on the adviser's account and the client's profile, with no organisation_id column,
-- so it stays with the adviser when a client accepts an invite and the profile moves to them.
CREATE TABLE IF NOT EXISTS adviser_clients (
  id              text PRIMARY KEY DEFAULT generate_cuid(),
  adviser_org_id  text NOT NULL,
  profile_id      text NOT NULL REFERENCES "BusinessProfile"("id") ON DELETE CASCADE,
  cohort          text CHECK (cohort IS NULL OR char_length(cohort) <= 60),
  notes           text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (adviser_org_id, profile_id)
);
CREATE INDEX IF NOT EXISTS adviser_clients_adviser_idx ON adviser_clients (adviser_org_id);
ALTER TABLE adviser_clients ENABLE ROW LEVEL SECURITY;
