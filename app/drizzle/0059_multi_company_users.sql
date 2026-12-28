-- One person, several companies (owner, 2026-12-28).
-- Every company keeps its own employee row (role, permissions, numbers, name), so isolation is unchanged.
-- Someone who works in more than one company has a separate sign-in row (company_id null) that owns the
-- password, sessions and two-step codes; each company's row points to it with login_user_id.
ALTER TABLE "user" ADD COLUMN login_user_id text REFERENCES "user"(id);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN last_company_id uuid REFERENCES company(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT user_login_link_ck CHECK (login_user_id IS NULL OR (company_id IS NOT NULL AND platform_role IS NULL AND login_user_id <> id));
--> statement-breakpoint
CREATE INDEX user_login_idx ON "user" (login_user_id);
--> statement-breakpoint
CREATE INDEX user_last_company_idx ON "user" (last_company_id);
--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT user_email_unique;
--> statement-breakpoint
-- An email signs in to exactly one account; employee rows of the same person repeat it.
CREATE UNIQUE INDEX user_login_email_uq ON "user" (email) WHERE login_user_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX user_company_login_uq ON "user" (company_id, login_user_id) WHERE login_user_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX user_email_idx ON "user" (email);
--> statement-breakpoint
-- What the sign-in service sees: accounts that sign in, never a company's row of a shared person.
CREATE VIEW login_user WITH (security_invoker = true) AS
  SELECT id, name, email, email_verified, image, role, locale, active, two_factor_enabled, created_at, updated_at
  FROM "user" WHERE login_user_id IS NULL;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON login_user TO dtcrm_app;
--> statement-breakpoint
-- A sign-in row nobody works with any more may be removed (outside any company's context only).
CREATE POLICY user_login_delete ON "user" FOR DELETE
  USING (app.role() = '' AND company_id IS NULL AND platform_role IS NULL);
--> statement-breakpoint
-- Push: a device can belong to one person in several companies, so the endpoint repeats per employee row.
ALTER TABLE push_subscription DROP CONSTRAINT push_subscription_endpoint_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX push_subscription_endpoint_user_uq ON push_subscription (endpoint, user_id);
--> statement-breakpoint
-- Last sign-in of a shared person counts only for the company they were working in.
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
    (SELECT max(se.created_at) FROM session se JOIN "user" u ON u.id = se.user_id OR (u.login_user_id = se.user_id AND se.active_company_id = u.company_id) WHERE u.company_id = c.id)
  FROM company c;
END $$;
