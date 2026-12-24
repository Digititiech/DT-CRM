CREATE TABLE "work_item_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"work_item_id" uuid NOT NULL,
	"user_id" text,
	"body" text NOT NULL,
	"mentions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_item_note" ADD CONSTRAINT "work_item_note_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_note" ADD CONSTRAINT "work_item_note_work_item_id_work_item_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_note" ADD CONSTRAINT "work_item_note_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_item_note_item_idx" ON "work_item_note" USING btree ("work_item_id","created_at");--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON work_item_note TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE work_item_note ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY note_select ON work_item_note FOR SELECT
  USING (company_id = app.cid() AND EXISTS (SELECT 1 FROM work_item w WHERE w.id = work_item_id));
--> statement-breakpoint
CREATE POLICY note_insert ON work_item_note FOR INSERT
  WITH CHECK (company_id = app.cid() AND (user_id = app.uid() OR (app.role() = 'system' AND user_id IS NULL)) AND EXISTS (SELECT 1 FROM work_item w WHERE w.id = work_item_id));
--> statement-breakpoint
CREATE POLICY note_delete ON work_item_note FOR DELETE
  USING (company_id = app.cid() AND (user_id = app.uid() OR app.privileged()));
