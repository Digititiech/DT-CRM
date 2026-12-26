-- Company lifecycle: a temporary pause (clock frozen, optional auto-resume) and a full stop.
ALTER TABLE company ADD COLUMN IF NOT EXISTS paused_at timestamptz;
--> statement-breakpoint
ALTER TABLE company ADD COLUMN IF NOT EXISTS resume_at timestamptz;
--> statement-breakpoint
ALTER TABLE company ADD COLUMN IF NOT EXISTS pause_extends boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE company ADD COLUMN IF NOT EXISTS status_before text;
--> statement-breakpoint
ALTER TABLE company ADD COLUMN IF NOT EXISTS stopped_at timestamptz;
