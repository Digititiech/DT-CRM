-- Row-Level Security: who can see and change what.
-- The app connects as role dtcrm_app (no BYPASSRLS). Every transaction sets
-- app.role ('admin' | 'manager' | 'agent' | 'system') and app.user_id
-- (see src/db/client.ts withActor). Missing settings = no access.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dtcrm_app') THEN
    CREATE ROLE dtcrm_app NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.role() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.role', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.uid() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.privileged() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT app.role() IN ('admin', 'manager', 'system') $$;
--> statement-breakpoint
-- SECURITY DEFINER so the check itself is not filtered by RLS.
CREATE OR REPLACE FUNCTION app.can_see_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT app.privileged()
    OR (app.role() = 'agent' AND app.uid() <> '' AND (
         EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
      OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
      OR EXISTS (SELECT 1 FROM conversation cv JOIN number_handler h ON h.number_id = cv.number_id
                 WHERE cv.contact_id = cid AND h.user_id = app.uid())
      OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
      OR EXISTS (SELECT 1 FROM work_item w JOIN work_item_watcher ww ON ww.work_item_id = w.id
                 WHERE w.contact_id = cid AND ww.user_id = app.uid())
    ))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.can_see_work_item(wid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (SELECT 1 FROM work_item w WHERE w.id = wid AND app.can_see_contact(w.contact_id))
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO dtcrm_app;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO dtcrm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dtcrm_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dtcrm_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dtcrm_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO dtcrm_app;
--> statement-breakpoint

-- contact
ALTER TABLE contact ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY contact_select ON contact FOR SELECT USING (app.can_see_contact(id));
--> statement-breakpoint
CREATE POLICY contact_insert ON contact FOR INSERT WITH CHECK (app.role() <> '');
--> statement-breakpoint
CREATE POLICY contact_update ON contact FOR UPDATE USING (app.can_see_contact(id)) WITH CHECK (true);
--> statement-breakpoint
-- Only admins, managers and the system change a contact's owner.
CREATE OR REPLACE FUNCTION app.guard_contact_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id AND NOT app.privileged() THEN
    RAISE EXCEPTION 'only managers can change the owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER contact_owner_guard BEFORE UPDATE ON contact
  FOR EACH ROW EXECUTE FUNCTION app.guard_contact_owner();
--> statement-breakpoint
CREATE POLICY contact_delete ON contact FOR DELETE USING (app.role() IN ('admin', 'system'));
--> statement-breakpoint

-- contact_follower / contact_tag: follow the contact
ALTER TABLE contact_follower ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY follower_all ON contact_follower FOR ALL
  USING (app.can_see_contact(contact_id)) WITH CHECK (app.can_see_contact(contact_id));
--> statement-breakpoint
ALTER TABLE contact_tag ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY contact_tag_all ON contact_tag FOR ALL
  USING (app.can_see_contact(contact_id)) WITH CHECK (app.can_see_contact(contact_id));
--> statement-breakpoint

-- conversation / message
ALTER TABLE conversation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (app.can_see_contact(contact_id)) WITH CHECK (app.can_see_contact(contact_id));
--> statement-breakpoint
ALTER TABLE message ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY message_all ON message FOR ALL
  USING (EXISTS (SELECT 1 FROM conversation cv WHERE cv.id = conversation_id))
  WITH CHECK (EXISTS (SELECT 1 FROM conversation cv WHERE cv.id = conversation_id));
--> statement-breakpoint

-- work items
ALTER TABLE work_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY work_item_select ON work_item FOR SELECT
  USING (app.can_see_contact(contact_id) OR assignee_user_id = app.uid());
--> statement-breakpoint
CREATE POLICY work_item_insert ON work_item FOR INSERT WITH CHECK (app.can_see_contact(contact_id));
--> statement-breakpoint
CREATE POLICY work_item_update ON work_item FOR UPDATE
  USING (app.can_see_contact(contact_id) OR assignee_user_id = app.uid()) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY work_item_delete ON work_item FOR DELETE USING (app.role() IN ('admin', 'system'));
--> statement-breakpoint
ALTER TABLE work_item_watcher ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY watcher_all ON work_item_watcher FOR ALL
  USING (app.can_see_work_item(work_item_id)) WITH CHECK (app.can_see_work_item(work_item_id));
--> statement-breakpoint

-- notifications: own only
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY notification_select ON notification FOR SELECT
  USING (user_id = app.uid() OR app.role() = 'system');
--> statement-breakpoint
CREATE POLICY notification_update ON notification FOR UPDATE
  USING (user_id = app.uid() OR app.role() = 'system');
--> statement-breakpoint
CREATE POLICY notification_insert ON notification FOR INSERT WITH CHECK (app.role() <> '');
--> statement-breakpoint

-- audit log: anyone signed in appends, managers/admins read
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_insert ON audit_log FOR INSERT WITH CHECK (app.role() <> '');
--> statement-breakpoint
CREATE POLICY audit_select ON audit_log FOR SELECT USING (app.privileged());
--> statement-breakpoint

-- settings: everyone reads, admins/system write
ALTER TABLE setting ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY setting_select ON setting FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY setting_write ON setting FOR ALL USING (app.role() IN ('admin', 'system'))
  WITH CHECK (app.role() IN ('admin', 'system'));
