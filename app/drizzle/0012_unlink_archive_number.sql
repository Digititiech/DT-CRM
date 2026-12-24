-- A phone linked to the GoHighLevel archive record by mistake: give the device
-- its own number, and move the messages that came from WhatsApp (not "ghl:") with it.
DO $$
DECLARE a record; nid uuid;
BEGIN
  FOR a IN SELECT * FROM whatsapp_number WHERE phone = '000000000000' AND device_id IS NOT NULL LOOP
    UPDATE whatsapp_number SET device_id = NULL, status = 'archive', history_synced_at = NULL, history_requested_at = NULL WHERE id = a.id;
    INSERT INTO whatsapp_number (company_id, phone, label, type, device_id, status, last_status_at)
    VALUES (a.company_id, NULL, 'رقم واتساب', 'customer_service', a.device_id, a.status, a.last_status_at)
    RETURNING id INTO nid;
    INSERT INTO conversation (company_id, contact_id, number_id, last_message_at)
      SELECT DISTINCT c.company_id, c.contact_id, nid, now()
      FROM message m JOIN conversation c ON c.id = m.conversation_id
      WHERE c.number_id = a.id AND (m.external_id IS NULL OR m.external_id NOT LIKE 'ghl:%')
    ON CONFLICT DO NOTHING;
    UPDATE message m SET conversation_id = n.id
      FROM conversation c, conversation n
      WHERE m.conversation_id = c.id AND c.number_id = a.id AND n.number_id = nid AND n.contact_id = c.contact_id
        AND (m.external_id IS NULL OR m.external_id NOT LIKE 'ghl:%');
    UPDATE conversation c SET last_message_at = coalesce((SELECT max(created_at) FROM message WHERE conversation_id = c.id), c.last_message_at)
      WHERE c.number_id IN (a.id, nid);
  END LOOP;
END $$;
