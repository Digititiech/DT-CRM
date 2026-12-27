-- (owner, 2026-12-27) "From each customer's responsible": the manager picks which employees'
-- numbers carry the campaign (empty = all), and may limit it to the customers of those numbers.
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS owner_numbers uuid[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS owner_only boolean NOT NULL DEFAULT false;
