-- Bookkeeping: chart of accounts, catalog, suppliers, quotes/invoices/credit notes, payments,
-- expenses and a double-entry journal. Issued documents are never edited or deleted.
CREATE TABLE IF NOT EXISTS fin_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  type text NOT NULL,
  kind text,
  system boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  unit text,
  price numeric(16,3) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 5,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_item_company_idx ON fin_item (company_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_supplier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  trn text,
  phone text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_supplier_company_idx ON fin_supplier (company_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_doc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  kind text NOT NULL,
  number text,
  status text NOT NULL DEFAULT 'draft',
  contact_id uuid REFERENCES contact(id) ON DELETE SET NULL,
  work_item_id uuid REFERENCES work_item(id) ON DELETE SET NULL,
  source_doc_id uuid REFERENCES fin_doc(id) ON DELETE SET NULL,
  buyer jsonb NOT NULL DEFAULT '{}',
  seller jsonb NOT NULL DEFAULT '{}',
  issue_date date,
  due_date date,
  valid_until date,
  currency text NOT NULL DEFAULT 'AED',
  tax_invoice boolean NOT NULL DEFAULT false,
  subtotal numeric(16,3) NOT NULL DEFAULT 0,
  discount_total numeric(16,3) NOT NULL DEFAULT 0,
  tax_total numeric(16,3) NOT NULL DEFAULT 0,
  total numeric(16,3) NOT NULL DEFAULT 0,
  paid_total numeric(16,3) NOT NULL DEFAULT 0,
  notes text,
  terms text,
  public_token text NOT NULL UNIQUE,
  sent_at timestamptz,
  viewed_at timestamptz,
  accepted_at timestamptz,
  accepted_by text,
  rejected_at timestamptz,
  reject_reason text,
  delivered_at timestamptz,
  delivery_note text,
  voided_at timestamptz,
  void_reason text,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, kind, number)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_company_kind_idx ON fin_doc (company_id, kind, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_contact_idx ON fin_doc (contact_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_work_item_idx ON fin_doc (work_item_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_source_idx ON fin_doc (source_doc_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_created_by_idx ON fin_doc (created_by);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_doc_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  doc_id uuid NOT NULL REFERENCES fin_doc(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  item_id uuid REFERENCES fin_item(id) ON DELETE SET NULL,
  description text NOT NULL,
  qty numeric(14,3) NOT NULL DEFAULT 1,
  unit_price numeric(16,3) NOT NULL DEFAULT 0,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  net numeric(16,3) NOT NULL DEFAULT 0,
  tax numeric(16,3) NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_line_doc_idx ON fin_doc_line (doc_id, position);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_line_item_idx ON fin_doc_line (item_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_doc_line_company_idx ON fin_doc_line (company_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_payment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  doc_id uuid NOT NULL REFERENCES fin_doc(id) ON DELETE RESTRICT,
  amount numeric(16,3) NOT NULL,
  date date NOT NULL,
  method text NOT NULL,
  reference text,
  account_id uuid NOT NULL REFERENCES fin_account(id) ON DELETE RESTRICT,
  note text,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_payment_doc_idx ON fin_payment (doc_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_payment_company_idx ON fin_payment (company_id, date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_payment_account_idx ON fin_payment (account_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_payment_created_by_idx ON fin_payment (created_by);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_expense (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  date date NOT NULL,
  supplier_id uuid REFERENCES fin_supplier(id) ON DELETE SET NULL,
  supplier_name text,
  supplier_trn text,
  account_id uuid NOT NULL REFERENCES fin_account(id) ON DELETE RESTRICT,
  paid_from_account_id uuid NOT NULL REFERENCES fin_account(id) ON DELETE RESTRICT,
  net numeric(16,3) NOT NULL,
  tax numeric(16,3) NOT NULL DEFAULT 0,
  total numeric(16,3) NOT NULL,
  currency text NOT NULL DEFAULT 'AED',
  reference text,
  attachment_path text,
  attachment_mime text,
  attachment_name text,
  note text,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_company_idx ON fin_expense (company_id, date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_supplier_idx ON fin_expense (supplier_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_account_idx ON fin_expense (account_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_paid_from_idx ON fin_expense (paid_from_account_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_expense_created_by_idx ON fin_expense (created_by);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_counter (
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  kind text NOT NULL,
  next integer NOT NULL DEFAULT 1,
  PRIMARY KEY (company_id, kind)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  date date NOT NULL,
  source text NOT NULL,
  source_id uuid,
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_journal_company_idx ON fin_journal (company_id, date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_journal_source_idx ON fin_journal (source, source_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fin_journal_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  journal_id uuid NOT NULL REFERENCES fin_journal(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES fin_account(id) ON DELETE RESTRICT,
  debit numeric(16,3) NOT NULL DEFAULT 0,
  credit numeric(16,3) NOT NULL DEFAULT 0,
  CHECK (debit >= 0 AND credit >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_journal_line_journal_idx ON fin_journal_line (journal_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_journal_line_account_idx ON fin_journal_line (account_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fin_journal_line_company_idx ON fin_journal_line (company_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON fin_account, fin_item, fin_supplier, fin_doc, fin_doc_line, fin_payment, fin_expense, fin_counter, fin_journal, fin_journal_line TO dtcrm_app;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['fin_account','fin_item','fin_supplier','fin_doc','fin_doc_line','fin_payment','fin_expense','fin_counter','fin_journal','fin_journal_line'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (company_id = app.cid()) WITH CHECK (company_id = app.cid())', t || '_company', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- The customer's page for a quote or invoice knows only its link token.
CREATE OR REPLACE FUNCTION app.fin_doc_by_token(p_token text)
RETURNS TABLE (company_id uuid, doc_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.company_id, d.id FROM fin_doc d JOIN company c ON c.id = d.company_id
  WHERE d.public_token = p_token AND d.status <> 'draft' AND c.status IN ('active','trial')
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.fin_doc_by_token(text) TO dtcrm_app;
