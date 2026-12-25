ALTER TABLE campaign ADD COLUMN IF NOT EXISTS body_ar text;
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS body_en text;
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS attachment_path text;
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS attachment_mime text;
--> statement-breakpoint
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS attachment_name text;
