-- Speed: the visibility check ran a SECURITY DEFINER function for every row,
-- even for admins who see everything (≈700 ms per inbox page at 30k contacts).
-- The per-agent part moves to its own function; can_see_contact becomes a
-- plain SQL function the planner can inline, so admins and "see all" users
-- short-circuit before any per-row call.
CREATE OR REPLACE FUNCTION app.agent_sees_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app COST 10000 AS $$
  SELECT app.role() = 'agent' AND app.uid() <> '' AND (
       EXISTS (SELECT 1 FROM contact c WHERE c.id = cid AND c.owner_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM contact_follower f WHERE f.contact_id = cid AND f.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM conversation cv JOIN number_handler h ON h.number_id = cv.number_id
               WHERE cv.contact_id = cid AND h.user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = cid AND w.assignee_user_id = app.uid())
    OR EXISTS (SELECT 1 FROM work_item w JOIN work_item_watcher ww ON ww.work_item_id = w.id
               WHERE w.contact_id = cid AND ww.user_id = app.uid())
  )
$$;
--> statement-breakpoint
ALTER FUNCTION app.can_see_contact(uuid) SECURITY INVOKER;
--> statement-breakpoint
ALTER FUNCTION app.can_see_contact(uuid) RESET ALL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.can_see_contact(cid uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app.cid() IS NOT NULL AND (app.privileged() OR app.see_all() OR app.agent_sees_contact(cid))
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.agent_sees_contact(uuid) TO dtcrm_app;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS conversation_company_recent_idx ON conversation (company_id, last_message_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_company_created_idx ON contact (company_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_follower_user_idx ON contact_follower (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS number_handler_user_idx ON number_handler (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_item_watcher_user_idx ON work_item_watcher (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS conversation_unread_idx ON conversation (company_id, last_message_at) WHERE unread_count > 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_item_company_created_idx ON work_item (company_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_company_recent_idx ON contact (company_id, last_activity_at DESC NULLS LAST, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_unowned_idx ON contact (company_id) WHERE owner_user_id IS NULL AND archived_at IS NULL;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_name_trgm_idx ON contact USING gin (name gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS contact_phone_trgm_idx ON contact USING gin (phone gin_trgm_ops);
