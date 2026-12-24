-- Multi-tenancy: every business row belongs to a company, and RLS only shows
-- rows of the company set for the transaction (app.company_id, see withActor).
-- Existing data (single-company installs) moves into a company named "default".

CREATE OR REPLACE FUNCTION app.cid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;
--> statement-breakpoint
-- "Sees all customers" switch for a non-manager user (e.g. accounts staff).
CREATE OR REPLACE FUNCTION app.see_all() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.see_all', true), '') = '1' $$;
--> statement-breakpoint
CREATE TABLE "company" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
INSERT INTO company (name, slug)
SELECT 'Default company', 'default'
WHERE EXISTS (SELECT 1 FROM "user") OR EXISTS (SELECT 1 FROM work_item_type) OR EXISTS (SELECT 1 FROM contact);
--> statement-breakpoint
DO $$
DECLARE
  t text;
  def uuid := (SELECT id FROM company WHERE slug = 'default');
BEGIN
  FOREACH t IN ARRAY ARRAY['contact','contact_follower','contact_tag','conversation','import_map','message',
                           'notification','number_handler','setting','tag','whatsapp_number','work_item',
                           'work_item_type','work_item_watcher']
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN company_id uuid DEFAULT app.cid()', t);
    IF def IS NOT NULL THEN
      EXECUTE format('UPDATE %I SET company_id = %L WHERE company_id IS NULL', t, def);
    END IF;
    EXECUTE format('ALTER TABLE %I ALTER COLUMN company_id SET NOT NULL', t);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (company_id) REFERENCES company(id) ON DELETE CASCADE',
                   t, t || '_company_id_company_id_fk');
  END LOOP;
  ALTER TABLE audit_log ADD COLUMN company_id uuid DEFAULT app.cid();
  IF def IS NOT NULL THEN
    UPDATE audit_log SET company_id = def WHERE company_id IS NULL;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "company_id" uuid DEFAULT app.cid();
--> statement-breakpoint
UPDATE "user" SET company_id = (SELECT id FROM company WHERE slug = 'default');
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "platform_role" text;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "permissions" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "active_company_id" uuid;
--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_active_company_id_company_id_fk" FOREIGN KEY ("active_company_id") REFERENCES "public"."company"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Uniqueness is now per company.
ALTER TABLE "contact" DROP CONSTRAINT "contact_phone_unique";
--> statement-breakpoint
ALTER TABLE "contact" DROP CONSTRAINT "contact_external_id_unique";
--> statement-breakpoint
ALTER TABLE "tag" DROP CONSTRAINT "tag_name_unique";
--> statement-breakpoint
ALTER TABLE "work_item" DROP CONSTRAINT "work_item_external_id_unique";
--> statement-breakpoint
ALTER TABLE "work_item_type" DROP CONSTRAINT "work_item_type_key_unique";
--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT "message_external_id_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX "message_company_external_uq" ON "message" USING btree ("company_id","external_id");
--> statement-breakpoint
ALTER TABLE "import_map" DROP CONSTRAINT "import_map_source_kind_external_id_pk";
--> statement-breakpoint
ALTER TABLE "setting" DROP CONSTRAINT "setting_pkey";
--> statement-breakpoint
ALTER TABLE "import_map" ADD CONSTRAINT "import_map_company_id_source_kind_external_id_pk" PRIMARY KEY("company_id","source","kind","external_id");
--> statement-breakpoint
ALTER TABLE "setting" ADD CONSTRAINT "setting_company_id_key_pk" PRIMARY KEY("company_id","key");
--> statement-breakpoint
CREATE UNIQUE INDEX "contact_company_phone_uq" ON "contact" USING btree ("company_id","phone");
--> statement-breakpoint
CREATE UNIQUE INDEX "contact_company_external_uq" ON "contact" USING btree ("company_id","external_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "tag_company_name_uq" ON "tag" USING btree ("company_id","name");
--> statement-breakpoint
CREATE UNIQUE INDEX "work_item_company_external_uq" ON "work_item" USING btree ("company_id","external_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "work_item_type_company_key_uq" ON "work_item_type" USING btree ("company_id","key");
--> statement-breakpoint

-- Visibility inside a company. Policies below always add company_id = app.cid().
CREATE OR REPLACE FUNCTION app.can_see_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT app.cid() IS NOT NULL AND (
    app.privileged() OR app.see_all()
    OR (app.role() = 'agent' AND app.uid() <> '' AND (
         EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
      OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
      OR EXISTS (SELECT 1 FROM conversation cv JOIN number_handler h ON h.number_id = cv.number_id
                 WHERE cv.contact_id = cid AND h.user_id = app.uid())
      OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
      OR EXISTS (SELECT 1 FROM work_item w JOIN work_item_watcher ww ON ww.work_item_id = w.id
                 WHERE w.contact_id = cid AND ww.user_id = app.uid())
    )))
$$;
--> statement-breakpoint
-- Webhooks arrive before we know the company: find it from the GOWA device id
-- (or, failing that, the receiving phone number).
CREATE OR REPLACE FUNCTION app.company_of_number(did text, ph text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT company_id FROM whatsapp_number
  WHERE (did IS NOT NULL AND device_id = did) OR (ph IS NOT NULL AND phone = ph)
  ORDER BY (device_id = did) DESC NULLS LAST
  LIMIT 1
$$;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO dtcrm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON company TO dtcrm_app;
--> statement-breakpoint

DROP POLICY contact_select ON contact;
--> statement-breakpoint
DROP POLICY contact_insert ON contact;
--> statement-breakpoint
DROP POLICY contact_update ON contact;
--> statement-breakpoint
DROP POLICY contact_delete ON contact;
--> statement-breakpoint
CREATE POLICY contact_select ON contact FOR SELECT USING (company_id = app.cid() AND app.can_see_contact(id));
--> statement-breakpoint
CREATE POLICY contact_insert ON contact FOR INSERT WITH CHECK (company_id = app.cid() AND app.role() <> '');
--> statement-breakpoint
CREATE POLICY contact_update ON contact FOR UPDATE USING (company_id = app.cid() AND app.can_see_contact(id))
  WITH CHECK (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY contact_delete ON contact FOR DELETE USING (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
DROP POLICY follower_all ON contact_follower;
--> statement-breakpoint
CREATE POLICY follower_all ON contact_follower FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id));
--> statement-breakpoint
DROP POLICY contact_tag_all ON contact_tag;
--> statement-breakpoint
CREATE POLICY contact_tag_all ON contact_tag FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id));
--> statement-breakpoint
DROP POLICY conversation_all ON conversation;
--> statement-breakpoint
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id));
--> statement-breakpoint
DROP POLICY message_all ON message;
--> statement-breakpoint
CREATE POLICY message_all ON message FOR ALL
  USING (company_id = app.cid() AND EXISTS (SELECT 1 FROM conversation cv WHERE cv.id = conversation_id))
  WITH CHECK (company_id = app.cid() AND EXISTS (SELECT 1 FROM conversation cv WHERE cv.id = conversation_id));
--> statement-breakpoint
DROP POLICY work_item_select ON work_item;
--> statement-breakpoint
DROP POLICY work_item_insert ON work_item;
--> statement-breakpoint
DROP POLICY work_item_update ON work_item;
--> statement-breakpoint
DROP POLICY work_item_delete ON work_item;
--> statement-breakpoint
CREATE POLICY work_item_select ON work_item FOR SELECT
  USING (company_id = app.cid() AND (app.can_see_contact(contact_id) OR assignee_user_id = app.uid()));
--> statement-breakpoint
CREATE POLICY work_item_insert ON work_item FOR INSERT
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id));
--> statement-breakpoint
CREATE POLICY work_item_update ON work_item FOR UPDATE
  USING (company_id = app.cid() AND (app.can_see_contact(contact_id) OR assignee_user_id = app.uid()))
  WITH CHECK (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY work_item_delete ON work_item FOR DELETE
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
DROP POLICY watcher_all ON work_item_watcher;
--> statement-breakpoint
CREATE POLICY watcher_all ON work_item_watcher FOR ALL
  USING (company_id = app.cid() AND app.can_see_work_item(work_item_id))
  WITH CHECK (company_id = app.cid() AND app.can_see_work_item(work_item_id));
--> statement-breakpoint
DROP POLICY notification_select ON notification;
--> statement-breakpoint
DROP POLICY notification_update ON notification;
--> statement-breakpoint
DROP POLICY notification_insert ON notification;
--> statement-breakpoint
CREATE POLICY notification_select ON notification FOR SELECT
  USING (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'));
--> statement-breakpoint
CREATE POLICY notification_update ON notification FOR UPDATE
  USING (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'));
--> statement-breakpoint
CREATE POLICY notification_insert ON notification FOR INSERT
  WITH CHECK (company_id = app.cid() AND app.role() <> '');
--> statement-breakpoint
DROP POLICY audit_insert ON audit_log;
--> statement-breakpoint
DROP POLICY audit_select ON audit_log;
--> statement-breakpoint
CREATE POLICY audit_insert ON audit_log FOR INSERT
  WITH CHECK (app.role() <> '' AND (company_id = app.cid() OR (company_id IS NULL AND app.cid() IS NULL)));
--> statement-breakpoint
CREATE POLICY audit_select ON audit_log FOR SELECT USING (company_id = app.cid() AND app.privileged());
--> statement-breakpoint
DROP POLICY setting_select ON setting;
--> statement-breakpoint
DROP POLICY setting_write ON setting;
--> statement-breakpoint
CREATE POLICY setting_select ON setting FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY setting_write ON setting FOR ALL
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system'))
  WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
-- Tables that had no RLS before: now isolated by company.
ALTER TABLE whatsapp_number ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY number_select ON whatsapp_number FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY number_write ON whatsapp_number FOR ALL
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system'))
  WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
ALTER TABLE number_handler ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY handler_select ON number_handler FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY handler_write ON number_handler FOR ALL
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system'))
  WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
ALTER TABLE tag ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tag_all ON tag FOR ALL USING (company_id = app.cid()) WITH CHECK (company_id = app.cid());
--> statement-breakpoint
ALTER TABLE work_item_type ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY type_select ON work_item_type FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY type_write ON work_item_type FOR ALL
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system'))
  WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
ALTER TABLE import_map ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY import_map_all ON import_map FOR ALL
  USING (company_id = app.cid() AND app.role() = 'system')
  WITH CHECK (company_id = app.cid() AND app.role() = 'system');

--> statement-breakpoint
-- Users: inside a company context only that company's staff (and yourself) are
-- visible. With no context set (the sign-in service, Better Auth) rows are open,
-- because sign-in must find the user before any company is known.
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY user_select ON "user" FOR SELECT
  USING (app.role() = '' OR id = app.uid() OR company_id = app.cid());
--> statement-breakpoint
CREATE POLICY user_insert ON "user" FOR INSERT
  WITH CHECK (app.role() = '' OR (company_id = app.cid() AND app.role() IN ('admin', 'system')));
--> statement-breakpoint
CREATE POLICY user_update ON "user" FOR UPDATE
  USING (app.role() = '' OR (company_id = app.cid() AND app.role() IN ('admin', 'system')))
  WITH CHECK (app.role() = '' OR (company_id = app.cid() AND app.role() IN ('admin', 'system')));
