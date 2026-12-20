-- Partner branding: an adviser, incubator or partner account shows its own name and logo
-- next to GrantsCopilot's on the client invite page and email.
ALTER TABLE "Organisation" ADD COLUMN IF NOT EXISTS "brandName" text, ADD COLUMN IF NOT EXISTS "brandLogoUrl" text;
