-- (owner, 2026-12-26) Strict privacy: an employee sees only the customers they are
-- responsible for (owner, follower, or assignee of one of the customer's cards) and the
-- unowned customers who wrote to a number they work on (the queue to take from).
-- Being a card watcher no longer opens a customer: watchers who must see them are managers.
-- Chats stay limited to the numbers the employee works on (0038). Managers see everything.
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact c JOIN conversation cv ON cv.contact_id = c.id
               WHERE c.id = cid AND c.owner_user_id IS NULL
                 AND (EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = cv.number_id AND h.user_id = app.uid())
                      OR EXISTS (SELECT 1 FROM whatsapp_number n WHERE n.id = cv.number_id AND n.owner_user_id = app.uid())))
  )
$$;
