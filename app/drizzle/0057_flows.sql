-- Automation v2 ("flows", owner 2026-12-28): versioned flows, runs that remember their place, a log per step.
CREATE TABLE flow (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  draft jsonb NOT NULL,
  version_id uuid,
  trigger_kind text,
  trigger_event text,
  next_run_at timestamptz,
  slot_day date,
  runs integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  paused_reason text,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE flow_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES flow(id) ON DELETE CASCADE,
  version integer NOT NULL,
  definition jsonb NOT NULL,
  published_by text REFERENCES "user"(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (flow_id, version)
);
--> statement-breakpoint
ALTER TABLE flow ADD CONSTRAINT flow_version_fk FOREIGN KEY (version_id) REFERENCES flow_version(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE flow_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES flow(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES flow_version(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES contact(id) ON DELETE CASCADE,
  started_by text NOT NULL,
  dedupe_key text NOT NULL,
  refs jsonb NOT NULL DEFAULT '{}'::jsonb,
  outputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  cursor jsonb NOT NULL DEFAULT '[0]'::jsonb,
  depth integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'queued',
  wake_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (flow_id, dedupe_key)
);
--> statement-breakpoint
CREATE TABLE flow_step_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES flow_run(id) ON DELETE CASCADE,
  step_id text NOT NULL,
  type text NOT NULL,
  status text NOT NULL,
  note text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX flow_event_idx ON flow (company_id, active, trigger_event);
--> statement-breakpoint
CREATE INDEX flow_due_idx ON flow (company_id, next_run_at) WHERE active;
--> statement-breakpoint
CREATE INDEX flow_version_id_idx ON flow (version_id);
--> statement-breakpoint
CREATE INDEX flow_created_by_idx ON flow (created_by);
--> statement-breakpoint
CREATE INDEX flow_version_company_idx ON flow_version (company_id);
--> statement-breakpoint
CREATE INDEX flow_version_published_by_idx ON flow_version (published_by);
--> statement-breakpoint
CREATE INDEX flow_run_due_idx ON flow_run (company_id, wake_at) WHERE status IN ('queued', 'waiting');
--> statement-breakpoint
CREATE INDEX flow_run_flow_idx ON flow_run (flow_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX flow_run_company_idx ON flow_run (company_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX flow_run_version_idx ON flow_run (version_id);
--> statement-breakpoint
CREATE INDEX flow_run_contact_idx ON flow_run (contact_id);
--> statement-breakpoint
CREATE INDEX flow_step_log_run_idx ON flow_step_log (run_id, at);
--> statement-breakpoint
CREATE INDEX flow_step_log_company_idx ON flow_step_log (company_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON flow, flow_version, flow_run, flow_step_log TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE flow ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE flow_version ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE flow_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE flow_step_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY flow_all ON flow FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
CREATE POLICY flow_version_all ON flow_version FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
CREATE POLICY flow_run_all ON flow_run FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
CREATE POLICY flow_step_log_all ON flow_step_log FOR ALL USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
-- When an invoice became overdue (the event fires once). Invoices already overdue today are marked without an event.
ALTER TABLE fin_doc ADD COLUMN overdue_at timestamptz;
--> statement-breakpoint
UPDATE fin_doc SET overdue_at = now() WHERE kind = 'invoice' AND status IN ('issued', 'partially_paid') AND due_date < (now() AT TIME ZONE 'Asia/Dubai')::date;
--> statement-breakpoint
-- Flows and their parts belong to the top package (and partners); a feature missing from a company's switches counts as on, so switch them off for the others.
UPDATE company SET features = coalesce(features, '{}'::jsonb) || '{"flows":false,"flows_time":false,"flows_branches":false,"flows_finance":false,"flows_api":false}'::jsonb WHERE plan IN ('basic', 'pro') AND NOT is_operator;
--> statement-breakpoint
UPDATE platform_setting SET value = jsonb_set(value, '{full,features}', (value #> '{full,features}') || '["flows","flows_time","flows_branches","flows_finance","flows_api"]'::jsonb)
  WHERE key = 'plans' AND jsonb_typeof(value #> '{full,features}') = 'array' AND NOT (value #> '{full,features}') ? 'flows';
--> statement-breakpoint
UPDATE platform_setting SET value = jsonb_set(value, '{partner,features}', (value #> '{partner,features}') || '["flows","flows_time","flows_branches","flows_finance","flows_api"]'::jsonb)
  WHERE key = 'plans' AND jsonb_typeof(value #> '{partner,features}') = 'array' AND NOT (value #> '{partner,features}') ? 'flows';
