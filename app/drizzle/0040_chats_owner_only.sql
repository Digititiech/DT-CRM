-- (owner, 2026-12-26) An employee sees a chat only when BOTH hold: they are the customer's
-- owner (responsible), and the chat is on a number they work on (own or assigned). The
-- customer's imported history (archive records) counts as theirs. Nothing else: followers
-- and card assignees see the customer record but not its chats, and unowned customers wait
-- for a manager (set a default assignee so new customers on shared numbers get an owner).
-- WhatsApp groups are not customers: a group's chat is open to everyone on its number.
CREATE OR REPLACE FUNCTION app.agent_owns_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 100 AS $$
  SELECT app.uid() <> '' AND EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.agent_owns_contact(uuid) TO dtcrm_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact c JOIN conversation cv ON cv.contact_id = c.id
               WHERE c.id = cid AND c.is_group AND app.agent_uses_number(cv.number_id))
  )
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.is_group_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 100 AS $$
  SELECT EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.is_group)
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_group_contact(uuid) TO dtcrm_app;
--> statement-breakpoint
DROP POLICY conversation_all ON conversation;
--> statement-breakpoint
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id)
         AND (app.privileged() OR (app.agent_uses_number(number_id) AND (app.agent_owns_contact(contact_id) OR app.is_group_contact(contact_id)))))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id)
         AND (app.privileged() OR (app.agent_uses_number(number_id) AND (app.agent_owns_contact(contact_id) OR app.is_group_contact(contact_id)))));
