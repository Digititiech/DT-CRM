-- (owner, 2026-12-27) An expense can be tied to the invoice it was spent for, so each job's
-- profit shows: invoice revenue (before VAT) minus the costs tied to it. Tying never changes the books.
ALTER TABLE fin_expense ADD COLUMN IF NOT EXISTS doc_id uuid REFERENCES fin_doc(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_doc_idx ON fin_expense (doc_id);
