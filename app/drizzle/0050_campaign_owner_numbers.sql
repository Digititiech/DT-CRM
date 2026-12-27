-- (owner, 2026-12-27) A manager may send a campaign to each customer from the WhatsApp number of
-- the customer's responsible employee (the number the customer already wrote to), falling back to
-- the campaign's own number (the manager's). Each recipient records the number used, so daily caps
-- count per number.
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS send_from text NOT NULL DEFAULT 'number';
--> statement-breakpoint
ALTER TABLE campaign_recipient ADD COLUMN IF NOT EXISTS number_id uuid REFERENCES whatsapp_number(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campaign_recipient_number_idx ON campaign_recipient (number_id, queued_at);
