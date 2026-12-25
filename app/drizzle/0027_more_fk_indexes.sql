-- Remaining foreign keys that deletes and per-company queries scan without an index.
CREATE INDEX IF NOT EXISTS conversation_number_idx ON conversation (number_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS message_sent_by_idx ON message (sent_by_user_id) WHERE sent_by_user_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_tag_tag_idx ON contact_tag (tag_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS task_work_item_idx ON task (work_item_id) WHERE work_item_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS form_submission_work_item_idx ON form_submission (work_item_id) WHERE work_item_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_job_rule_idx ON automation_job (rule_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_job_company_idx ON automation_job (company_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS audit_log_company_idx ON audit_log (company_id, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mail_log_company_idx ON mail_log (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_item_note_company_idx ON work_item_note (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS task_company_idx ON task (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS form_submission_company_idx ON form_submission (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS user_company_idx ON "user" (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_number_owner_idx ON whatsapp_number (owner_user_id) WHERE owner_user_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS session_user_idx ON session (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS account_user_idx ON account (user_id);
--> statement-breakpoint
-- Remembers the phone of a removed number, so linking that phone again brings its chats back.
ALTER TABLE whatsapp_number ADD COLUMN IF NOT EXISTS former_phone text;
--> statement-breakpoint
-- Numbers removed before this column existed kept their phone in the label: "name (971…)".
UPDATE whatsapp_number SET former_phone = substring(label from '\((\d{8,15})\)\s*$')
WHERE status = 'archive' AND former_phone IS NULL AND phone IS NULL AND label ~ '\(\d{8,15}\)\s*$';
