-- Reading in the program shows the customer the blue ticks (owner, 2026-12-30).
-- receipt_at: when to tell WhatsApp the message was read; empty = nothing to tell. The worker sends them.
ALTER TABLE message ADD COLUMN receipt_at timestamptz;
CREATE INDEX message_receipt_idx ON message (company_id, receipt_at) WHERE receipt_at IS NOT NULL;

-- "All chats" staff (customer service) see the WHOLE thread of a customer who is on a number they work on
-- (owner, 2026-12-30). Old history alone does not count: the customer must be on a live number of theirs.
CREATE FUNCTION app.agent_works_thread(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER COST 1000 SET search_path TO 'public', 'app' AS $$
  SELECT app.uid() <> '' AND EXISTS (
    SELECT 1 FROM conversation cv JOIN whatsapp_number n ON n.id = cv.number_id
    WHERE cv.contact_id = cid AND n.status <> 'archive'
      AND (n.owner_user_id = app.uid() OR EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = n.id AND h.user_id = app.uid())))
$$;
DROP POLICY conversation_all ON conversation;
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_owns_contact(contact_id)
    OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.is_group_contact(contact_id)))
    OR (app.all_chats() AND NOT app.is_group_contact(contact_id) AND app.agent_works_thread(contact_id))))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_owns_contact(contact_id)
    OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.is_group_contact(contact_id)))
    OR (app.all_chats() AND NOT app.is_group_contact(contact_id) AND app.agent_works_thread(contact_id))));
