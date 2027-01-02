-- «محادثة جديدة» (owner, 2027-01-02). How many people a number has written to first since a moment, and when last: an
-- employee sees only their own chats, while the protection counts the whole number. Two figures, no names, own company only.
CREATE OR REPLACE FUNCTION app.new_chat_usage(nid uuid, since timestamptz) RETURNS TABLE (n int, last_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int, max(f.first_at) FROM (
    SELECT cv.contact_id, min(m.created_at) AS first_at
    FROM message m JOIN conversation cv ON cv.id = m.conversation_id
    WHERE m.company_id = app.cid() AND m.created_at >= since AND cv.number_id = nid AND m.direction = 'out' AND m.kind <> 'note'
      AND m.status <> 'failed' AND (m.origin IS NULL OR m.origin = 'phone')
    GROUP BY cv.contact_id) f
  WHERE NOT EXISTS (
    SELECT 1 FROM conversation c2 JOIN message p ON p.conversation_id = c2.id
    WHERE c2.contact_id = f.contact_id AND p.created_at < f.first_at AND p.kind <> 'note' AND p.status <> 'failed');
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.new_chat_usage(uuid, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.new_chat_usage(uuid, timestamptz) TO dtcrm_app;
--> statement-breakpoint
-- The new permission inbox.start_chat: whoever could write in the inbox could already begin a chat, so they keep it.
UPDATE "user" SET permissions = jsonb_set(permissions, '{inbox,extras}', coalesce(permissions #> '{inbox,extras}', '{}'::jsonb) || '{"start_chat": true}'::jsonb)
WHERE permissions #>> '{inbox,level}' = 'write';
