-- (owner, 2026-12-27) Professional document templates, payment receipts, delivery notes, and how a
-- customer accepted (drawn signature, link confirmation, or recorded by staff) shown on the document.
ALTER TABLE fin_doc ADD COLUMN IF NOT EXISTS accepted_method text;
--> statement-breakpoint
ALTER TABLE fin_doc ADD COLUMN IF NOT EXISTS accepted_signature text;
--> statement-breakpoint
UPDATE fin_doc SET accepted_method = CASE WHEN accepted_by = 'staff' THEN 'staff' ELSE 'link' END WHERE accepted_at IS NOT NULL AND accepted_method IS NULL;
--> statement-breakpoint
-- A delivery-note line points at the invoice line it delivers (partial deliveries add up).
ALTER TABLE fin_doc_line ADD COLUMN IF NOT EXISTS source_line_id uuid REFERENCES fin_doc_line(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_line_source_idx ON fin_doc_line (source_line_id);
--> statement-breakpoint
-- Every payment is a numbered receipt (RC-YYYY-NNNN) with its own customer link.
ALTER TABLE fin_payment ADD COLUMN IF NOT EXISTS number text;
--> statement-breakpoint
ALTER TABLE fin_payment ADD COLUMN IF NOT EXISTS public_token text;
--> statement-breakpoint
UPDATE fin_payment SET public_token = md5(random()::text || id::text || clock_timestamp()::text) WHERE public_token IS NULL;
--> statement-breakpoint
WITH n AS (
  SELECT id, company_id, row_number() OVER (PARTITION BY company_id ORDER BY created_at, id) AS k, extract(year FROM date)::int AS y
  FROM fin_payment WHERE number IS NULL
)
UPDATE fin_payment p SET number = 'RC-' || n.y || '-' || lpad(n.k::text, 4, '0') FROM n WHERE p.id = n.id;
--> statement-breakpoint
INSERT INTO fin_counter (company_id, kind, next)
  SELECT company_id, 'receipt', count(*) + 1 FROM fin_payment GROUP BY company_id
  ON CONFLICT (company_id, kind) DO UPDATE SET next = greatest(fin_counter.next, excluded.next);
--> statement-breakpoint
ALTER TABLE fin_payment ALTER COLUMN public_token SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fin_payment_token_uq ON fin_payment (public_token);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fin_payment_number_uq ON fin_payment (company_id, number);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.fin_payment_by_token(p_token text)
RETURNS TABLE (company_id uuid, payment_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.company_id, p.id FROM fin_payment p JOIN company c ON c.id = p.company_id
  WHERE p.public_token = p_token AND c.status IN ('active','trial')
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.fin_payment_by_token(text) TO dtcrm_app;
