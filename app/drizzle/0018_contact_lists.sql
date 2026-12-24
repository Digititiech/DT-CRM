CREATE TABLE "contact_list" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"query" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact_list" ADD CONSTRAINT "contact_list_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_list" ADD CONSTRAINT "contact_list_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_list_user_idx" ON "contact_list" USING btree ("company_id","user_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON contact_list TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE contact_list ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY contact_list_read ON contact_list FOR SELECT USING (company_id = app.cid() AND (user_id IS NULL OR user_id = app.uid() OR app.privileged()));
--> statement-breakpoint
CREATE POLICY contact_list_write ON contact_list FOR ALL USING (company_id = app.cid() AND (user_id = app.uid() OR app.privileged())) WITH CHECK (company_id = app.cid() AND (user_id = app.uid() OR (user_id IS NULL AND app.privileged())));
