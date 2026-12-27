-- Email as an inbox channel (owner, 2026-12-27; platform CRM only for now).
-- An email account is a row in whatsapp_number with type 'email' (so chats, visibility,
-- "send from" and employee assignment work as for numbers) plus its server settings here.
ALTER TYPE number_type ADD VALUE IF NOT EXISTS 'email';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS email_account (
  number_id uuid PRIMARY KEY REFERENCES whatsapp_number(id) ON DELETE CASCADE,
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  address text NOT NULL,
  from_name text NOT NULL DEFAULT '',
  imap_host text NOT NULL,
  imap_port integer NOT NULL DEFAULT 993,
  smtp_host text NOT NULL,
  smtp_port integer NOT NULL DEFAULT 465,
  username text NOT NULL,
  pass_sealed text NOT NULL,
  uid_validity bigint,
  last_uid bigint NOT NULL DEFAULT 0,
  last_check_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS email_account_company_idx ON email_account (company_id);
--> statement-breakpoint
ALTER TABLE email_account ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS email_account_admin ON email_account;
--> statement-breakpoint
CREATE POLICY email_account_admin ON email_account FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin','system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin','system'));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON email_account TO dtcrm_app;
--> statement-breakpoint
-- Threading: the subject and Message-ID of each email, so replies stay in the customer's thread.
ALTER TABLE message ADD COLUMN IF NOT EXISTS email_subject text;
--> statement-breakpoint
ALTER TABLE message ADD COLUMN IF NOT EXISTS email_message_id text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_email_lower_idx ON contact (company_id, lower(email));
