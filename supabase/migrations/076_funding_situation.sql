-- What makes funding difficult for this business, as the visitor described it on a landing page
-- ("poor credit, trading 6 years") and the circumstances read from it. Shown on the dashboard
-- as "Your funding plan". Shape: { "text": string, "circumstances": string[], "savedAt": ISO date }.
ALTER TABLE "BusinessProfile" ADD COLUMN IF NOT EXISTS "fundingSituation" JSONB;
