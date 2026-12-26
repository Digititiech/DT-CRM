-- (owner, 2026-12-27) Deleting a WhatsApp number removes it from the company for good. Its chats are
-- not tied to it: they move to the company's one history record («سجل المحادثات السابقة»), where each
-- chat is read by the customer's responsible employee (and managers). Nothing comes back when the same
-- phone is linked again, in this company or any other. Past-number rows that exist today are folded now.
ALTER TABLE whatsapp_number ADD COLUMN IF NOT EXISTS is_history boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE whatsapp_number SET is_history = true WHERE phone = '000000000000';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.fold_number(nid uuid) RETURNS void
LANGUAGE plpgsql AS $$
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
      FROM conversation old JOIN conversation h ON h.contact_id = old.contact_id AND h.number_id = hid
      WHERE m.conversation_id = old.id AND old.number_id = nid;
    UPDATE task t SET conversation_id = h.id
      FROM conversation old JOIN conversation h ON h.contact_id = old.contact_id AND h.number_id = hid
      WHERE t.conversation_id = old.id AND old.number_id = nid;
    UPDATE conversation h SET last_message_at = greatest(h.last_message_at, old.last_message_at)
      FROM conversation old WHERE old.number_id = nid AND h.number_id = hid AND h.contact_id = old.contact_id;
    DELETE FROM conversation old USING conversation h
      WHERE old.number_id = nid AND h.number_id = hid AND h.contact_id = old.contact_id;
    UPDATE conversation SET number_id = hid, unread_count = 0 WHERE number_id = nid;
  END IF;
  DELETE FROM whatsapp_number WHERE id = nid;
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.fold_number(uuid) TO dtcrm_app;
--> statement-breakpoint
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT id FROM whatsapp_number WHERE status = 'archive' AND NOT is_history LOOP
    PERFORM app.fold_number(r.id);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE whatsapp_number DROP COLUMN IF EXISTS former_phone;
