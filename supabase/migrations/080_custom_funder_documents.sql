-- Documents a funder asks for in its own words.
--   Document.label           the business's own name for a document ("Letter of support from
--                            Bristol City Council"), shown instead of the file name.
--   grant_custom_documents   per grant, the documents this funder asks for that the business added
--                            itself, each ticked or linked to an uploaded Document. It carries
--                            organisation_id and profile_id, so a client invite moves it with the
--                            profile (accept_client_invite).
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "label" text;

CREATE TABLE IF NOT EXISTS grant_custom_documents (
  id               text PRIMARY KEY DEFAULT generate_cuid(),
  organisation_id  text NOT NULL,
  profile_id       text NOT NULL REFERENCES "BusinessProfile"("id") ON DELETE CASCADE,
  grant_id         text NOT NULL,
  title            text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  note             text CHECK (note IS NULL OR char_length(note) <= 500),
  document_id      text REFERENCES "Document"("id") ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'have')),
  created_by       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS grant_custom_documents_profile_grant_idx ON grant_custom_documents (organisation_id, profile_id, grant_id);
ALTER TABLE grant_custom_documents ENABLE ROW LEVEL SECURITY;
