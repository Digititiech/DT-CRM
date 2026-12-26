ALTER TABLE contact_list ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE contact_list ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
