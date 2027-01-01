-- Review 2027-01-01, item 1: a company may change its currency; each journal entry keeps the currency it was made in,
-- so the books of two currencies are never added together. Issued documents are not touched.
ALTER TABLE fin_journal ADD COLUMN currency text;
--> statement-breakpoint
UPDATE fin_journal j SET currency = coalesce(
  (SELECT d.currency FROM fin_doc d WHERE d.id = j.source_id),
  (SELECT d.currency FROM fin_payment p JOIN fin_doc d ON d.id = p.doc_id WHERE p.id = j.source_id),
  (SELECT e.currency FROM fin_expense e WHERE e.id = j.source_id),
  (SELECT s.value->>'currency' FROM setting s WHERE s.company_id = j.company_id AND s.key = 'settings.region'),
  'AED');
--> statement-breakpoint
ALTER TABLE fin_journal ALTER COLUMN currency SET NOT NULL;
--> statement-breakpoint
-- Item 3: when WhatsApp was last read for this number (a message arrived, or the check every few minutes succeeded).
ALTER TABLE whatsapp_number ADD COLUMN last_sync_at timestamptz;
--> statement-breakpoint
-- Numbers already linked start from now; the worker moves it within minutes.
UPDATE whatsapp_number SET last_sync_at = now() WHERE status = 'connected' AND NOT is_history;
