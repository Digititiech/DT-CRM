-- (owner, 2026-12-26) Customer-service staff see and answer every chat on the numbers they
-- work on, like a manager there (permission inbox.all_chats, on in the CS preset). The
-- customers of those chats open for them too; cards stay with their assignees.
CREATE OR REPLACE FUNCTION app.all_chats() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.all_chats', true), '') = '1' $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.all_chats() TO dtcrm_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact c JOIN conversation cv ON cv.contact_id = c.id
               WHERE c.id = cid AND (c.is_group OR app.all_chats()) AND app.agent_uses_number(cv.number_id))
  )
$$;
--> statement-breakpoint
DROP POLICY conversation_all ON conversation;
--> statement-breakpoint
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id)
         AND (app.privileged() OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.agent_owns_contact(contact_id) OR app.is_group_contact(contact_id)))))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id)
         AND (app.privileged() OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.agent_owns_contact(contact_id) OR app.is_group_contact(contact_id)))));
