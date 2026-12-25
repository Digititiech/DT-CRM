ALTER TABLE campaign ADD COLUMN IF NOT EXISTS schedule jsonb;
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS end_at timestamptz;
