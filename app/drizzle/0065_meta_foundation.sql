-- Meta integration, phase 1 foundation (docs/meta-integration-builder-spec.md).
-- An Instagram account, a Facebook page (Messenger) or an official WhatsApp number is a channel like the others:
-- a whatsapp_number row with one of these types, so chats, visibility and "send from" work the same.
ALTER TYPE number_type ADD VALUE IF NOT EXISTS 'instagram';
--> statement-breakpoint
ALTER TYPE number_type ADD VALUE IF NOT EXISTS 'messenger';
--> statement-breakpoint
ALTER TYPE number_type ADD VALUE IF NOT EXISTS 'whatsapp_meta';
--> statement-breakpoint
-- One official sign-in of a company. The token is sealed; it is wiped when the sign-in is removed.
CREATE TABLE meta_connection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  meta_user_id text NOT NULL,
  meta_user_name text,
  token_sealed text,
  scopes text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'broken', 'removed')),
  last_error text,
  connected_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, meta_user_id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE TABLE meta_asset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('page', 'instagram', 'whatsapp')),
  external_id text NOT NULL,
  parent_external_id text,
  name text NOT NULL,
  picture_url text,
  token_sealed text,
  number_id uuid REFERENCES whatsapp_number(id) ON DELETE SET NULL,
  modules jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'broken', 'unlinked')),
  last_error text,
  last_event_at timestamptz,
  linked_at timestamptz NOT NULL DEFAULT now(),
  unlinked_at timestamptz,
  FOREIGN KEY (company_id, connection_id) REFERENCES meta_connection (company_id, id) ON DELETE CASCADE,
  CHECK (status <> 'unlinked' OR (token_sealed IS NULL AND unlinked_at IS NOT NULL))
);
--> statement-breakpoint
-- One Meta asset, one company: the database refuses the second link whatever the code does.
CREATE UNIQUE INDEX meta_asset_one_company_uq ON meta_asset (kind, external_id) WHERE status <> 'unlinked';
--> statement-breakpoint
CREATE INDEX meta_asset_company_idx ON meta_asset (company_id, connection_id);
--> statement-breakpoint
CREATE INDEX meta_asset_number_idx ON meta_asset (number_id);
--> statement-breakpoint
-- Every event exactly as Meta sent it, stored before anything else is done with it. The key makes a repeat harmless.
CREATE TABLE meta_event (
  id bigserial PRIMARY KEY,
  event_key text NOT NULL UNIQUE,
  object text NOT NULL,
  asset_external_id text NOT NULL,
  type text NOT NULL,
  company_id uuid REFERENCES company(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'ignored', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  error text,
  received_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX meta_event_due_idx ON meta_event (next_at) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX meta_event_company_idx ON meta_event (company_id, received_at DESC);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON meta_connection, meta_asset, meta_event TO dtcrm_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE meta_event_id_seq TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE meta_connection ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE meta_connection FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE meta_asset ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE meta_asset FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE meta_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Tokens are for the company's admin pages and the worker only; employees never read these rows.
CREATE POLICY meta_connection_admin ON meta_connection FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
CREATE POLICY meta_asset_admin ON meta_asset FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
-- The raw queue belongs to no company until its asset is known: out of reach from inside any company.
CREATE POLICY meta_event_all ON meta_event FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
-- Which company an event is for. Only a linked asset answers; an unlinked one stops at once.
CREATE FUNCTION app.company_of_meta(k text, ext text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT company_id FROM meta_asset WHERE kind = k AND external_id = ext AND status <> 'unlinked'
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.company_of_meta(text, text) TO dtcrm_app;
