-- The platform operator's own company (its CRM for subscribers and prospects). At most one.
ALTER TABLE company ADD COLUMN IF NOT EXISTS is_operator boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS company_one_operator_uq ON company (is_operator) WHERE is_operator;
