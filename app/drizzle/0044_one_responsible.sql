-- (owner, 2026-12-26) A customer has exactly one responsible employee (the owner) plus
-- followers; nothing else. Assigning a card IS making that employee the customer's owner,
-- and changing the owner moves the customer's open cards with it. Employees see the
-- customers they own or follow and all of those customers' cards; managers see everything.

-- 1. Visibility: owner or follower (plus group chats / all-chats staff on their numbers).
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact c JOIN conversation cv ON cv.contact_id = c.id
               WHERE c.id = cid AND (c.is_group OR app.all_chats()) AND app.agent_uses_number(cv.number_id))
  )
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.agent_owner_or_follower(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 100 AS $$
  SELECT app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid()))
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.agent_owner_or_follower(uuid) TO dtcrm_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.can_see_work_item(wid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1 FROM work_item w WHERE w.id = wid AND (
      app.privileged() OR (app.see_all() AND app.can_see_contact(w.contact_id)) OR app.agent_owner_or_follower(w.contact_id)
    )
  )
$$;
--> statement-breakpoint
DROP POLICY work_item_select ON work_item;
--> statement-breakpoint
DROP POLICY work_item_update ON work_item;
--> statement-breakpoint
CREATE POLICY work_item_select ON work_item FOR SELECT
  USING (company_id = app.cid() AND (app.privileged() OR (app.see_all() AND app.can_see_contact(contact_id)) OR app.agent_owner_or_follower(contact_id)));
--> statement-breakpoint
CREATE POLICY work_item_update ON work_item FOR UPDATE
  USING (company_id = app.cid() AND (app.privileged() OR (app.see_all() AND app.can_see_contact(contact_id)) OR app.agent_owner_or_follower(contact_id)))
  WITH CHECK (company_id = app.cid());
--> statement-breakpoint
-- 2. The owner guard lets the sync below through (it only runs from a permitted change).
CREATE OR REPLACE FUNCTION app.guard_contact_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id AND NOT app.privileged()
     AND coalesce(current_setting('app.owner_sync', true), '') <> '1'
     AND NOT (OLD.owner_user_id IS NULL AND NEW.owner_user_id = app.uid()) THEN
    RAISE EXCEPTION 'only managers can change the owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- 3. Bring today's data in line: open cards follow the customer's owner; a customer with no
--    owner takes the assignee of their most recently active open card.
SELECT set_config('app.owner_sync', '1', false);
--> statement-breakpoint
UPDATE work_item w SET assignee_user_id = c.owner_user_id
  FROM contact c
  WHERE c.id = w.contact_id AND w.status = 'open' AND c.owner_user_id IS NOT NULL
    AND w.assignee_user_id IS DISTINCT FROM c.owner_user_id;
--> statement-breakpoint
UPDATE contact c SET owner_user_id = x.assignee
  FROM (SELECT DISTINCT ON (contact_id) contact_id, assignee_user_id AS assignee FROM work_item
        WHERE status = 'open' AND assignee_user_id IS NOT NULL
        ORDER BY contact_id, last_activity_at DESC NULLS LAST, created_at DESC) x
  WHERE c.id = x.contact_id AND c.owner_user_id IS NULL;
--> statement-breakpoint
UPDATE work_item w SET assignee_user_id = c.owner_user_id
  FROM contact c
  WHERE c.id = w.contact_id AND w.status = 'open' AND c.owner_user_id IS NOT NULL
    AND w.assignee_user_id IS DISTINCT FROM c.owner_user_id;
--> statement-breakpoint
SELECT set_config('app.owner_sync', '', false);
--> statement-breakpoint
-- 4. Keep it that way. Owner changes move the open cards; assigning a card moves the owner
--    (and the customer's other open cards). Depth checks stop the two from looping.
CREATE OR REPLACE FUNCTION app.sync_cards_to_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  UPDATE work_item SET assignee_user_id = NEW.owner_user_id, updated_at = now()
    WHERE contact_id = NEW.id AND status = 'open' AND assignee_user_id IS DISTINCT FROM NEW.owner_user_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER contact_owner_moves_cards AFTER UPDATE OF owner_user_id ON contact
  FOR EACH ROW WHEN (NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id)
  EXECUTE FUNCTION app.sync_cards_to_owner();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.sync_owner_to_card() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  PERFORM set_config('app.owner_sync', '1', true);
  UPDATE contact SET owner_user_id = NEW.assignee_user_id, updated_at = now()
    WHERE id = NEW.contact_id AND owner_user_id IS DISTINCT FROM NEW.assignee_user_id;
  UPDATE work_item SET assignee_user_id = NEW.assignee_user_id, updated_at = now()
    WHERE contact_id = NEW.contact_id AND status = 'open' AND id <> NEW.id AND assignee_user_id IS DISTINCT FROM NEW.assignee_user_id;
  PERFORM set_config('app.owner_sync', '', true);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER card_assignee_moves_owner AFTER UPDATE OF assignee_user_id ON work_item
  FOR EACH ROW WHEN (NEW.assignee_user_id IS NOT NULL AND NEW.status = 'open' AND NEW.assignee_user_id IS DISTINCT FROM OLD.assignee_user_id)
  EXECUTE FUNCTION app.sync_owner_to_card();
--> statement-breakpoint
-- A new card: a manager's explicit pick makes that employee responsible; otherwise the card
-- takes the customer's owner, or gives an unowned customer its assignee as owner.
CREATE OR REPLACE FUNCTION app.new_card_responsible() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE cur text;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  SELECT owner_user_id INTO cur FROM contact WHERE id = NEW.contact_id;
  IF cur IS NOT NULL AND NEW.assignee_user_id IS DISTINCT FROM cur AND app.role() NOT IN ('admin', 'manager') THEN
    NEW.assignee_user_id := cur;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER card_new_responsible BEFORE INSERT ON work_item
  FOR EACH ROW EXECUTE FUNCTION app.new_card_responsible();
--> statement-breakpoint
CREATE TRIGGER card_new_moves_owner AFTER INSERT ON work_item
  FOR EACH ROW WHEN (NEW.assignee_user_id IS NOT NULL AND NEW.status = 'open')
  EXECUTE FUNCTION app.sync_owner_to_card();
