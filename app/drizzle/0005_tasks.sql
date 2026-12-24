CREATE TYPE "public"."task_status" AS ENUM('open', 'done');--> statement-breakpoint
CREATE TABLE "task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"due_at" timestamp with time zone,
	"remind_minutes" integer,
	"reminded_at" timestamp with time zone,
	"assignee_user_id" text NOT NULL,
	"created_by_user_id" text,
	"contact_id" uuid,
	"work_item_id" uuid,
	"conversation_id" uuid,
	"source" text DEFAULT 'manual' NOT NULL,
	"status" "task_status" DEFAULT 'open' NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_work_item_id_work_item_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_assignee_idx" ON "task" USING btree ("assignee_user_id","status","due_at");--> statement-breakpoint
CREATE INDEX "task_due_idx" ON "task" USING btree ("status","due_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.team_tasks() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.team_tasks', true), '') = '1' $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.team_tasks() TO dtcrm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON task TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE task ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Managers, admins and people with the team-tasks permission see every task in the company; others see tasks assigned to them or that they created.
CREATE POLICY task_select ON task FOR SELECT
  USING (company_id = app.cid() AND (app.privileged() OR app.team_tasks() OR assignee_user_id = app.uid() OR created_by_user_id = app.uid()));
--> statement-breakpoint
CREATE POLICY task_insert ON task FOR INSERT
  WITH CHECK (company_id = app.cid() AND app.role() <> ''
    AND (app.privileged() OR created_by_user_id = app.uid())
    AND (contact_id IS NULL OR app.can_see_contact(contact_id)));
--> statement-breakpoint
CREATE POLICY task_update ON task FOR UPDATE
  USING (company_id = app.cid() AND (app.privileged() OR assignee_user_id = app.uid() OR created_by_user_id = app.uid()))
  WITH CHECK (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY task_delete ON task FOR DELETE
  USING (company_id = app.cid() AND (app.privileged() OR created_by_user_id = app.uid()));
