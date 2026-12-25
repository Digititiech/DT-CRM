-- Foreign keys without an index make every delete scan the referencing table.
-- message.reply_to_id (ON DELETE SET NULL) turned deleting a large number record
-- into a scan of all messages per deleted message.
CREATE INDEX IF NOT EXISTS message_reply_to_idx ON message (reply_to_id) WHERE reply_to_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS conversation_star_conversation_idx ON conversation_star (conversation_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS task_conversation_idx ON task (conversation_id) WHERE conversation_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS task_contact_idx ON task (contact_id) WHERE contact_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campaign_recipient_contact_idx ON campaign_recipient (contact_id);
--> statement-breakpoint
-- No app statement may hang for hours again; big deletes run in batches in the worker.
ALTER ROLE dtcrm_app SET statement_timeout = '5min';
--> statement-breakpoint
ALTER ROLE dtcrm_app SET idle_in_transaction_session_timeout = '10min';
