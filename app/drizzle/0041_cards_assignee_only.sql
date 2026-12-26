-- (owner, 2026-12-26) In the workflows an employee sees only the cards they are responsible
-- for (the card's assignee). Owning or following the customer no longer shows the customer's
-- other cards. Managers see every card; an employee with the "see all customers" switch
-- sees the cards of the customers that switch opens.
CREATE OR REPLACE FUNCTION app.can_see_work_item(wid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1 FROM work_item w WHERE w.id = wid AND (
      app.privileged() OR (app.see_all() AND app.can_see_contact(w.contact_id)) OR (w.assignee_user_id = app.uid() AND app.uid() <> '')
    )
  )
$$;
--> statement-breakpoint
DROP POLICY work_item_select ON work_item;
--> statement-breakpoint
DROP POLICY work_item_update ON work_item;
--> statement-breakpoint
CREATE POLICY work_item_select ON work_item FOR SELECT
  USING (company_id = app.cid() AND (app.privileged() OR (app.see_all() AND app.can_see_contact(contact_id)) OR (assignee_user_id = app.uid() AND app.uid() <> '')));
--> statement-breakpoint
CREATE POLICY work_item_update ON work_item FOR UPDATE
  USING (company_id = app.cid() AND (app.privileged() OR (app.see_all() AND app.can_see_contact(contact_id)) OR (assignee_user_id = app.uid() AND app.uid() <> '')))
  WITH CHECK (company_id = app.cid());
