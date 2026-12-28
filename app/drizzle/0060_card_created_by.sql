-- Who opened a card and from where (owner, 2026-12-28). The name is kept, so it stays after the employee is deleted.
ALTER TABLE "work_item" ADD COLUMN IF NOT EXISTS "source" text;
--> statement-breakpoint
ALTER TABLE "work_item" ADD COLUMN IF NOT EXISTS "created_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "work_item" ADD COLUMN IF NOT EXISTS "created_by_name" text;
--> statement-breakpoint
-- Cards already here: only what is certain. "form" = came through a form, but not known whether staff or the customer filled it in.
UPDATE "work_item" w SET "source" = 'staff', "created_by_user_id" = a.uid, "created_by_name" = a.name
FROM (SELECT DISTINCT ON (l.entity_id) l.entity_id, u.id AS uid, u.name FROM "audit_log" l JOIN "user" u ON u.id = l.actor_user_id
      WHERE l.entity = 'work_item' AND l.action = 'created' ORDER BY l.entity_id, l.id) a
WHERE a.entity_id = w.id::text;
--> statement-breakpoint
UPDATE "work_item" w SET "source" = 'form' WHERE w.source IS NULL AND EXISTS (SELECT 1 FROM "form_submission" f WHERE f.work_item_id = w.id);
--> statement-breakpoint
UPDATE "work_item" SET "source" = 'import' WHERE "source" IS NULL AND "external_id" LIKE 'ghl:%';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "work_item_created_by_idx" ON "work_item" ("created_by_user_id");
