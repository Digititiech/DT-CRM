ALTER TABLE "company" ADD COLUMN "plan" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "subscription_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "platform_permissions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Cross-company figures for the platform console. Callable only inside a transaction the
-- platform code marked with app.platform = '1' (same trust model as the RLS settings).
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
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status <> 'archive'),
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status = 'connected'),
    (SELECT count(*)::int FROM whatsapp_number n WHERE n.company_id = c.id AND n.status NOT IN ('connected', 'archive') AND n.device_id IS NOT NULL),
    (SELECT count(*)::int FROM work_item w WHERE w.company_id = c.id AND w.status = 'open' AND w.archived_at IS NULL),
    (SELECT count(*)::int FROM message m WHERE m.company_id = c.id AND m.created_at > now() - interval '30 days'),
    (SELECT max(se.created_at) FROM session se JOIN "user" u ON u.id = se.user_id WHERE u.company_id = c.id)
  FROM company c;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.platform_audit(lim int, before_id bigint)
RETURNS TABLE (id bigint, at timestamptz, company_id uuid, actor_user_id text, action text, entity_id text, data jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.platform', true), '') <> '1' THEN RAISE EXCEPTION 'platform only'; END IF;
  RETURN QUERY
  SELECT a.id, a.at, a.company_id, a.actor_user_id, a.action, a.entity_id, a.data
  FROM audit_log a
  WHERE a.action LIKE 'platform.%' AND (before_id IS NULL OR a.id < before_id)
  ORDER BY a.id DESC LIMIT least(lim, 200);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_company_stats() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_audit(int, bigint) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.platform_company_stats() TO dtcrm_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.platform_audit(int, bigint) TO dtcrm_app;
