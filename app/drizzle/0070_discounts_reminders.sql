-- Order of 2027-01-02. Item 6: a fixed-amount discount beside the percentage, on a line or on the whole document,
-- a cap for each employee, and a manager's approval above it. Issued documents are not touched: their new columns say "none".
ALTER TABLE fin_doc_line ADD COLUMN discount_amount numeric(16, 3) NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE fin_doc
  ADD COLUMN discount_kind text NOT NULL DEFAULT 'pct' CHECK (discount_kind IN ('pct', 'amount')),
  ADD COLUMN discount_value numeric(16, 3) NOT NULL DEFAULT 0,
  ADD COLUMN doc_discount numeric(16, 3) NOT NULL DEFAULT 0,
  ADD COLUMN discount_reason text,
  ADD COLUMN discount_state text CHECK (discount_state IN ('pending', 'approved', 'rejected')),
  ADD COLUMN discount_ok_pct numeric(7, 4),
  ADD COLUMN discount_asked_by text REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN discount_asked_at timestamptz,
  ADD COLUMN discount_decided_by text REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN discount_decided_at timestamptz,
  ADD COLUMN discount_note text;
--> statement-breakpoint
CREATE INDEX fin_doc_discount_asked_by_idx ON fin_doc (discount_asked_by);
--> statement-breakpoint
CREATE INDEX fin_doc_discount_decided_by_idx ON fin_doc (discount_decided_by);
--> statement-breakpoint
CREATE INDEX fin_doc_discount_pending_idx ON fin_doc (company_id, discount_asked_at) WHERE discount_state = 'pending';
--> statement-breakpoint
-- The employee's own cap in percent; null = the company's general cap from the finance settings.
ALTER TABLE "user" ADD COLUMN max_discount_pct numeric(5, 2) CHECK (max_discount_pct BETWEEN 0 AND 100);
--> statement-breakpoint
-- Item 7: every document or payment reminder sent by hand, with its exact words and who sent it.
CREATE TABLE fin_sent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  doc_id uuid NOT NULL REFERENCES fin_doc(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('document', 'reminder')),
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  sent_to text NOT NULL,
  body text NOT NULL,
  sent_by text REFERENCES "user"(id) ON DELETE SET NULL,
  sent_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX fin_sent_company_idx ON fin_sent (company_id);
--> statement-breakpoint
CREATE INDEX fin_sent_doc_idx ON fin_sent (doc_id, created_at);
--> statement-breakpoint
CREATE INDEX fin_sent_sent_by_idx ON fin_sent (sent_by);
--> statement-breakpoint
ALTER TABLE fin_sent ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE fin_sent FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY fin_sent_private ON fin_sent FOR ALL
  USING (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_sent.doc_id))
  WITH CHECK (company_id = app.cid() AND EXISTS (SELECT 1 FROM fin_doc d WHERE d.id = fin_sent.doc_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON fin_sent TO dtcrm_app;
--> statement-breakpoint
-- Item 2: the opt-out line sent with a campaign, frozen with its message. Campaigns made before this have none.
ALTER TABLE campaign ADD COLUMN opt_out_ar text, ADD COLUMN opt_out_en text;
--> statement-breakpoint
-- Item 2: every page counts the same thing. A company's "WhatsApp numbers" are its live QR numbers, as in its package's
-- limit; mailboxes, Meta channels and the record of old chats are not numbers.
CREATE OR REPLACE FUNCTION app.platform_company_stats()
RETURNS TABLE (company_id uuid, users int, active_users int, contacts int, numbers int, numbers_connected int, numbers_down int, open_cards int, messages_30d int, last_login timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.platform', true), '') <> '1' THEN RAISE EXCEPTION 'platform only'; END IF;
  RETURN QUERY
  SELECT c.id,
    (SELECT count(*)::int FROM "user" u WHERE u.company_id = c.id),
    (SELECT count(*)::int FROM "user" u WHERE u.company_id = c.id AND u.active),
    (SELECT count(*)::int FROM contact x WHERE x.company_id = c.id),
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status <> 'archive' AND n.type IN ('sales', 'customer_service', 'promotion')),
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status = 'connected' AND n.type IN ('sales', 'customer_service', 'promotion')),
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status NOT IN ('connected', 'archive') AND n.device_id IS NOT NULL AND n.type IN ('sales', 'customer_service', 'promotion')),
    (SELECT count(*)::int FROM work_item w WHERE w.company_id = c.id AND w.status = 'open' AND w.archived_at IS NULL),
    (SELECT count(*)::int FROM message m WHERE m.company_id = c.id AND m.created_at > now() - interval '30 days'),
    (SELECT max(se.created_at) FROM session se JOIN "user" u ON u.id = se.user_id OR (u.login_user_id = se.user_id AND se.active_company_id = u.company_id) WHERE u.company_id = c.id)
  FROM company c;
END $$;
