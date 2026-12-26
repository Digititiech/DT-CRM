-- (owner, 2026-12-26) An employee sees only the customers they own or follow, and only
-- the chats of the WhatsApp numbers they are assigned to. Unowned customers who wrote to a
-- number stay visible to that number's team (the unassigned queue). Cards assigned to or
-- watched by them keep their customer visible so assigned work never disappears.
-- Imported history (the GoHighLevel log) and past numbers stay readable with the customer.
CREATE OR REPLACE FUNCTION app.agent_uses_number(nid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 1000 AS $$
  SELECT app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = nid AND h.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM whatsapp_number n WHERE n.id = nid AND (n.owner_user_id = app.uid() OR n.status = 'archive'))
  )
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact c JOIN conversation cv ON cv.contact_id = c.id
               WHERE c.id = cid AND c.owner_user_id IS NULL
                 AND (EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = cv.number_id AND h.user_id = app.uid())
                      OR EXISTS (SELECT 1 FROM whatsapp_number n WHERE n.id = cv.number_id AND n.owner_user_id = app.uid())))
    OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w JOIN work_item_watcher ww ON ww.work_item_id = w.id
               WHERE w.contact_id = cid AND ww.user_id = app.uid())
  )
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.agent_uses_number(uuid) TO dtcrm_app;
--> statement-breakpoint
DROP POLICY conversation_all ON conversation;
--> statement-breakpoint
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_uses_number(number_id)))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_uses_number(number_id)));
--> statement-breakpoint
-- The number an employee sends from by default (Settings → Employees → WhatsApp numbers).
ALTER TABLE "user" ADD COLUMN default_number_id uuid REFERENCES whatsapp_number(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS user_default_number_idx ON "user" (default_number_id);
--> statement-breakpoint
-- WhatsApp groups: a group is a contact record (phone = its group id …@g.us), owned by no one,
-- visible to the team of the number it lives on. Messages keep who wrote them in the group.
ALTER TABLE contact ADD COLUMN is_group boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE message ADD COLUMN sender_name text;
--> statement-breakpoint
ALTER TABLE message ADD COLUMN sender_phone text;
--> statement-breakpoint
-- (owner, 2026-12-26) Moving a customer to another employee is for managers only.
-- An employee may still take an unowned customer for themselves (team inbox).
CREATE OR REPLACE FUNCTION app.guard_contact_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id AND NOT app.privileged()
     AND NOT (OLD.owner_user_id IS NULL AND NEW.owner_user_id = app.uid()) THEN
    RAISE EXCEPTION 'only managers can change the owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
