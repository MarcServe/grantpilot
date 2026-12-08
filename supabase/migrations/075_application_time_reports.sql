-- How long an application really took, reported by the business after submitting it, next to
-- the "Time to apply" estimate shown at the time. Used to check and tune the estimates.
CREATE TABLE IF NOT EXISTS "ApplicationTimeReport" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  profile_id TEXT,
  grant_id TEXT NOT NULL,
  application_id TEXT,
  -- The band the business chose: under_30, under_1h, 1_2h, 2_4h, half_day, day_plus.
  reported_band TEXT NOT NULL CHECK (reported_band IN ('under_30', 'under_1h', '1_2h', '2_4h', 'half_day', 'day_plus')),
  -- The estimate GrantsCopilot showed for this business and grant when the report was made.
  estimate_label TEXT,
  estimate_minutes INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, grant_id)
);

CREATE INDEX IF NOT EXISTS "ApplicationTimeReport_grant_id_idx" ON "ApplicationTimeReport" (grant_id);

-- Only the server (service key) reads and writes reports.
ALTER TABLE "ApplicationTimeReport" ENABLE ROW LEVEL SECURITY;
