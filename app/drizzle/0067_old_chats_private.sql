-- Old chats (imported history, deleted numbers) belong to no number any more, so nobody "works on" them.
-- Until now every employee counted as working on the history record: customer service could read every
-- customer's old chats, and every employee the groups of a deleted number. They stay with the customer's
-- responsible employee and managers; customer service still reads the whole thread of a customer who is on
-- a live number of theirs (agent_works_thread).
CREATE OR REPLACE FUNCTION app.agent_uses_number(nid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER COST 1000 SET search_path TO 'public', 'app' AS $$
  SELECT app.uid() <> '' AND EXISTS (
    SELECT 1 FROM whatsapp_number n WHERE n.id = nid AND n.status <> 'archive'
      AND (n.owner_user_id = app.uid() OR EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = n.id AND h.user_id = app.uid())))
$$;
