ALTER TABLE work_item ADD COLUMN IF NOT EXISTS closed_at timestamptz;
--> statement-breakpoint
UPDATE work_item SET closed_at = updated_at WHERE status <> 'open' AND closed_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_item_company_created_idx ON work_item (company_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_item_company_closed_idx ON work_item (company_id, closed_at) WHERE closed_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS message_company_created_idx ON message (company_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_company_created_idx ON contact (company_id, created_at);
