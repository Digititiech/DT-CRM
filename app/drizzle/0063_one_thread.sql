-- One thread per customer (owner, 2026-12-30). A row of "conversation" is one channel of that thread:
-- customer × our number (or mailbox) × the customer's own address on it.
ALTER TABLE conversation ADD COLUMN peer_phone text NOT NULL DEFAULT '';
DROP INDEX conversation_contact_number_uq;
CREATE UNIQUE INDEX conversation_contact_number_uq ON conversation (contact_id, number_id, peer_phone);

-- When it arrived, when it was read, by whom and where.
ALTER TABLE message ADD COLUMN delivered_at timestamptz;
ALTER TABLE message ADD COLUMN read_at timestamptz;
ALTER TABLE message ADD COLUMN read_by_user_id text;
ALTER TABLE message ADD COLUMN read_via text;
ALTER TABLE message ADD COLUMN voice boolean NOT NULL DEFAULT false;
ALTER TABLE message ADD COLUMN duration_sec integer;

-- Other addresses of the same customer (kept by a merge), so they never become a second customer again.
CREATE TABLE contact_phone (
  company_id uuid NOT NULL DEFAULT app.cid() REFERENCES company(id) ON DELETE CASCADE,
  phone text NOT NULL,
  contact_id uuid NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, phone)
);
CREATE INDEX contact_phone_contact_idx ON contact_phone (contact_id);
ALTER TABLE contact_phone ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_phone FORCE ROW LEVEL SECURITY;
CREATE POLICY contact_phone_select ON contact_phone FOR SELECT USING (company_id = app.cid() AND app.can_see_contact(contact_id));
CREATE POLICY contact_phone_write ON contact_phone FOR ALL
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system')) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_phone TO dtcrm_app;

-- The responsible employee sees the customer's whole thread, whichever number or mailbox it came through.
-- "All chats" and groups stay limited to the numbers the employee works on.
DROP POLICY conversation_all ON conversation;
CREATE POLICY conversation_all ON conversation FOR ALL
  USING (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_owns_contact(contact_id)
    OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.is_group_contact(contact_id)))))
  WITH CHECK (company_id = app.cid() AND app.can_see_contact(contact_id) AND (app.privileged() OR app.agent_owns_contact(contact_id)
    OR (app.agent_uses_number(number_id) AND (app.all_chats() OR app.is_group_contact(contact_id)))));

CREATE OR REPLACE FUNCTION app.fold_number(nid uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE co uuid; hid uuid;
BEGIN
  SELECT company_id INTO co FROM whatsapp_number WHERE id = nid AND NOT is_history;
  IF co IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM conversation WHERE number_id = nid) THEN
    SELECT id INTO hid FROM whatsapp_number WHERE company_id = co AND is_history ORDER BY created_at LIMIT 1;
    IF hid IS NULL THEN
      INSERT INTO whatsapp_number (company_id, label, type, status, is_history)
      VALUES (co, 'سجل المحادثات السابقة', 'customer_service', 'archive', true) RETURNING id INTO hid;
    END IF;
    -- nothing waits to be sent from a number that is gone
    UPDATE message SET status = 'failed', scheduled_at = NULL
      WHERE status = 'scheduled' AND conversation_id IN (SELECT id FROM conversation WHERE number_id = nid);
    UPDATE message m SET conversation_id = h.id
      FROM conversation old JOIN conversation h ON h.contact_id = old.contact_id AND h.number_id = hid AND h.peer_phone = old.peer_phone
      WHERE m.conversation_id = old.id AND old.number_id = nid;
    UPDATE task t SET conversation_id = h.id
      FROM conversation old JOIN conversation h ON h.contact_id = old.contact_id AND h.number_id = hid AND h.peer_phone = old.peer_phone
      WHERE t.conversation_id = old.id AND old.number_id = nid;
    UPDATE conversation h SET last_message_at = greatest(h.last_message_at, old.last_message_at)
      FROM conversation old WHERE old.number_id = nid AND h.number_id = hid AND h.contact_id = old.contact_id AND h.peer_phone = old.peer_phone;
    DELETE FROM conversation old USING conversation h
      WHERE old.number_id = nid AND h.number_id = hid AND h.contact_id = old.contact_id AND h.peer_phone = old.peer_phone;
    UPDATE conversation SET number_id = hid, unread_count = 0 WHERE number_id = nid;
  END IF;
  DELETE FROM whatsapp_number WHERE id = nid;
END $$;
