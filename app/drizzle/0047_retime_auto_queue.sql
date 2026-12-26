-- Automatic messages queued while "send in working hours only" was on keep waiting after the switch
-- is turned off. For companies that have it off, the waiting automatic messages start again now,
-- about 40 s apart per number (the app re-times the queue itself on every later hours change).
WITH q AS (
  SELECT m.id, row_number() OVER (PARTITION BY c.number_id ORDER BY m.scheduled_at, m.created_at) AS n
  FROM message m
  JOIN conversation c ON c.id = m.conversation_id
  JOIN setting st ON st.company_id = m.company_id AND st.key = 'settings.region'
  WHERE m.status = 'scheduled'
    AND (m.origin IN ('automation', 'api', 'finance') OR (m.origin IS NULL AND m.sent_by_user_id IS NULL))
    AND (st.value ->> 'sendInHoursOnly') = 'false'
)
UPDATE message m SET scheduled_at = now() + q.n * interval '40 seconds' FROM q WHERE m.id = q.id;
