-- The GoHighLevel archive record was linked to a live phone and took its number.
-- Keep that record as the live number (device, phone, new messages), and move
-- the imported history ("ghl:" messages) to a fresh archive record.
DO $$
DECLARE live record; arch uuid;
BEGIN
  FOR live IN SELECT * FROM whatsapp_number WHERE label = 'سجل GoHighLevel' AND device_id IS NOT NULL AND phone IS DISTINCT FROM '000000000000' LOOP
    INSERT INTO whatsapp_number (company_id, phone, label, type, status)
    VALUES (live.company_id, '000000000000', 'سجل GoHighLevel', 'customer_service', 'archive')
    ON CONFLICT (phone) DO UPDATE SET status = 'archive'
    RETURNING id INTO arch;
    UPDATE whatsapp_number SET label = 'رقم واتساب', type = 'customer_service' WHERE id = live.id;

    -- one archive conversation per customer that has imported history
    INSERT INTO conversation (company_id, contact_id, number_id, last_message_at, unread_count)
      SELECT c.company_id, c.contact_id, arch, c.last_message_at, 0
      FROM conversation c
      WHERE c.number_id = live.id AND EXISTS (SELECT 1 FROM message m WHERE m.conversation_id = c.id AND m.external_id LIKE 'ghl:%')
    ON CONFLICT DO NOTHING;
    UPDATE message m SET conversation_id = a.id
      FROM conversation c, conversation a
      WHERE m.conversation_id = c.id AND c.number_id = live.id AND a.number_id = arch AND a.contact_id = c.contact_id
        AND m.external_id LIKE 'ghl:%';
    -- live conversations left with no messages were only history
    DELETE FROM conversation c WHERE c.number_id = live.id AND NOT EXISTS (SELECT 1 FROM message m WHERE m.conversation_id = c.id);
    UPDATE conversation c SET last_message_at = coalesce((SELECT max(created_at) FROM message WHERE conversation_id = c.id), c.last_message_at)
      WHERE c.number_id IN (live.id, arch);
  END LOOP;
END $$;
