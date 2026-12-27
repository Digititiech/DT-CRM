-- Deleting an employee keeps their name on their history (owner, 2026-12-27):
-- sent messages keep it in sender_name, closed cards in former_assignee_name.
ALTER TABLE "work_item" ADD COLUMN IF NOT EXISTS "former_assignee_name" text;
