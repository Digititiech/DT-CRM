-- Platform API (owner, 2026-12-28): keys that manage the platform itself, outgoing events, and a log of what keys did.
CREATE TABLE platform_api_key (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  prefix text NOT NULL,
  hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{}',
  allowed_ips text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz,
  -- A key works only while the platform admin who made it still is one.
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  last_ip text,
  revoked_at timestamptz
);
--> statement-breakpoint
CREATE INDEX platform_api_key_created_by_idx ON platform_api_key (created_by);
--> statement-breakpoint
CREATE TABLE platform_api_log (
  id bigserial PRIMARY KEY,
  key_id uuid REFERENCES platform_api_key(id) ON DELETE CASCADE,
  method text NOT NULL,
  path text NOT NULL,
  status integer NOT NULL,
  error text,
  ip text,
  at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX platform_api_log_key_idx ON platform_api_log (key_id, id DESC);
--> statement-breakpoint
CREATE TABLE platform_webhook (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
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
CREATE TABLE platform_webhook_delivery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL REFERENCES platform_webhook(id) ON DELETE CASCADE,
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
CREATE INDEX platform_webhook_delivery_hook_idx ON platform_webhook_delivery (webhook_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX platform_webhook_delivery_due_idx ON platform_webhook_delivery (next_at) WHERE status = 'pending';
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_api_key, platform_api_log, platform_webhook, platform_webhook_delivery TO dtcrm_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE platform_api_log_id_seq TO dtcrm_app;
--> statement-breakpoint
-- Out of reach from inside any company's context.
ALTER TABLE platform_api_key ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE platform_api_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE platform_webhook ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE platform_webhook_delivery ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY platform_api_key_all ON platform_api_key FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
CREATE POLICY platform_api_log_all ON platform_api_log FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
CREATE POLICY platform_webhook_all ON platform_webhook FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
CREATE POLICY platform_webhook_delivery_all ON platform_webhook_delivery FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
-- New rows of the platform log, oldest first: what the platform's outgoing events are made from.
CREATE FUNCTION app.platform_events(after_id bigint, lim int)
RETURNS TABLE (id bigint, at timestamptz, company_id uuid, action text, entity_id text, data jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.platform', true), '') <> '1' THEN RAISE EXCEPTION 'platform only'; END IF;
  RETURN QUERY
  -- Two seconds' delay, so a change still being saved with a lower number is not skipped.
  SELECT a.id, a.at, a.company_id, a.action, a.entity_id, a.data FROM audit_log a
  WHERE a.id > after_id AND a.action LIKE 'platform.%' AND a.at < now() - interval '2 seconds'
  ORDER BY a.id LIMIT least(lim, 500);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_events(bigint, int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.platform_events(bigint, int) TO dtcrm_app;
--> statement-breakpoint
-- Start from now: history is never sent out as news.
INSERT INTO platform_setting (key, value) SELECT 'platform_events', jsonb_build_object('after', coalesce(max(id), 0)) FROM audit_log ON CONFLICT (key) DO NOTHING;
