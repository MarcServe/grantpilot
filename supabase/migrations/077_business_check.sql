-- The "before you apply" business check: what public records (Companies House register and filed
-- accounts) say about a company, rated, with an AI-written summary, risks, support routes and
-- founder questions that each cite the facts they rest on.
CREATE TABLE IF NOT EXISTS "BusinessCheck" (
  "id" TEXT PRIMARY KEY DEFAULT generate_cuid(),
  "organisationId" TEXT NOT NULL REFERENCES "Organisation"("id") ON DELETE CASCADE,
  "profileId" TEXT REFERENCES "BusinessProfile"("id") ON DELETE SET NULL,
  "companyNumber" TEXT NOT NULL,
  "companyName" TEXT NOT NULL,
  -- "self": a business checking itself; "adviser": an adviser checking a client.
  "audience" TEXT NOT NULL DEFAULT 'self',
  "facts" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "analysis" JSONB,
  "gaps" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "summary" JSONB,
  "createdById" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "BusinessCheck_org_created_idx" ON "BusinessCheck"("organisationId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "BusinessCheck_profile_idx" ON "BusinessCheck"("profileId", "createdAt" DESC);
ALTER TABLE "BusinessCheck" ENABLE ROW LEVEL SECURITY;

-- Key traits of the latest check, so matching can flag clashes without reading the whole check.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "businessCheckSummary" JSONB;
