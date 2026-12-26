-- Integrations hub: API keys, outgoing webhooks (+ their deliveries) and requests for integrations not built yet.
CREATE TABLE IF NOT EXISTS api_key (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{}',
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS api_key_company_idx ON api_key (company_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS api_key_created_by_idx ON api_key (created_by);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS webhook_endpoint (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  url text NOT NULL,
  events text[] NOT NULL DEFAULT '{}',
  secret_sealed text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  failures integer NOT NULL DEFAULT 0,
  last_status integer,
  last_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS webhook_endpoint_company_idx ON webhook_endpoint (company_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS webhook_delivery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  endpoint_id uuid NOT NULL REFERENCES webhook_endpoint(id) ON DELETE CASCADE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  response_code integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS webhook_delivery_due_idx ON webhook_delivery (status, next_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS webhook_delivery_endpoint_idx ON webhook_delivery (endpoint_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS webhook_delivery_company_idx ON webhook_delivery (company_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS integration_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  key text NOT NULL,
  user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS integration_request_user_idx ON integration_request (user_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON api_key, webhook_endpoint, webhook_delivery, integration_request TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE api_key ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE webhook_endpoint ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE webhook_delivery ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE integration_request ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY api_key_admin ON api_key FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin','system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin','system'));
--> statement-breakpoint
CREATE POLICY webhook_endpoint_admin ON webhook_endpoint FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin','system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin','system'));
--> statement-breakpoint
CREATE POLICY webhook_delivery_admin ON webhook_delivery FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin','system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin','system'));
--> statement-breakpoint
CREATE POLICY integration_request_all ON integration_request FOR ALL USING (company_id = app.cid()) WITH CHECK (company_id = app.cid());
--> statement-breakpoint
-- An API request knows only its key: this finds the company, without opening the table to everyone.
CREATE OR REPLACE FUNCTION app.api_key_lookup(p_hash text)
RETURNS TABLE (key_id uuid, company_id uuid, scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT k.id, k.company_id, k.scopes FROM api_key k
  JOIN company c ON c.id = k.company_id
  WHERE k.hash = p_hash AND k.revoked_at IS NULL AND c.status IN ('active','trial') AND NOT c.is_demo
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.api_key_lookup(text) TO dtcrm_app;
--> statement-breakpoint
-- Platform view of demand for integrations not built yet (counts only).
CREATE OR REPLACE FUNCTION app.integration_demand()
RETURNS TABLE (key text, companies bigint, last_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.key, count(*), max(r.created_at) FROM integration_request r
  WHERE current_setting('app.platform', true) = '1'
  GROUP BY r.key
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.integration_demand() TO dtcrm_app;
