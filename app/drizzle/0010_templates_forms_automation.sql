CREATE TABLE "automation_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"rule_id" uuid,
	"branch" text,
	"step" integer DEFAULT 0 NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automation_rule" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"trigger" text NOT NULL,
	"trigger_filter" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"match" text DEFAULT 'all' NOT NULL,
	"conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"else_actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"title_ar" text DEFAULT '' NOT NULL,
	"title_en" text DEFAULT '' NOT NULL,
	"intro_ar" text DEFAULT '' NOT NULL,
	"intro_en" text DEFAULT '' NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"create_type_key" text,
	"tag" text,
	"thanks_ar" text DEFAULT 'شكراً لك، وصلنا طلبك وسنتواصل معك قريباً.' NOT NULL,
	"thanks_en" text DEFAULT 'Thank you, we received your request and will contact you soon.' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_submission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"form_id" uuid NOT NULL,
	"contact_id" uuid,
	"work_item_id" uuid,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"body_ar" text DEFAULT '' NOT NULL,
	"body_en" text DEFAULT '' NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_job" ADD CONSTRAINT "automation_job_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_job" ADD CONSTRAINT "automation_job_rule_id_automation_rule_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."automation_rule"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_rule" ADD CONSTRAINT "automation_rule_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission" ADD CONSTRAINT "form_submission_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission" ADD CONSTRAINT "form_submission_form_id_form_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."form"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission" ADD CONSTRAINT "form_submission_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_submission" ADD CONSTRAINT "form_submission_work_item_id_work_item_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_template" ADD CONSTRAINT "message_template_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_job_due_idx" ON "automation_job" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "automation_rule_trigger_idx" ON "automation_rule" USING btree ("company_id","trigger","active");--> statement-breakpoint
CREATE UNIQUE INDEX "form_company_slug_uq" ON "form" USING btree ("company_id","slug");--> statement-breakpoint
CREATE INDEX "form_submission_form_idx" ON "form_submission" USING btree ("form_id","created_at");--> statement-breakpoint
CREATE INDEX "form_submission_contact_idx" ON "form_submission" USING btree ("contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_template_company_name_uq" ON "message_template" USING btree ("company_id","name");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON message_template, form, form_submission, automation_rule, automation_job TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE message_template ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY template_read ON message_template FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY template_write ON message_template FOR ALL USING (company_id = app.cid() AND app.privileged()) WITH CHECK (company_id = app.cid() AND app.privileged());
--> statement-breakpoint
ALTER TABLE form ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY form_read ON form FOR SELECT USING (company_id = app.cid());
--> statement-breakpoint
CREATE POLICY form_write ON form FOR ALL USING (company_id = app.cid() AND app.privileged()) WITH CHECK (company_id = app.cid() AND app.privileged());
--> statement-breakpoint
ALTER TABLE form_submission ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Submissions follow the customer's visibility; only the system (public form) writes them.
CREATE POLICY submission_read ON form_submission FOR SELECT USING (company_id = app.cid() AND (contact_id IS NULL OR app.can_see_contact(contact_id)));
--> statement-breakpoint
CREATE POLICY submission_write ON form_submission FOR INSERT WITH CHECK (company_id = app.cid() AND app.role() IN ('system', 'admin'));
--> statement-breakpoint
ALTER TABLE automation_rule ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY rule_read ON automation_rule FOR SELECT USING (company_id = app.cid() AND (app.privileged() OR app.role() = 'system'));
--> statement-breakpoint
CREATE POLICY rule_write ON automation_rule FOR ALL USING (company_id = app.cid() AND (app.role() IN ('admin', 'system'))) WITH CHECK (company_id = app.cid() AND app.role() IN ('admin', 'system'));
--> statement-breakpoint
ALTER TABLE automation_job ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Any signed-in action may queue an event; only the system (worker) and admins read or change jobs.
CREATE POLICY job_insert ON automation_job FOR INSERT WITH CHECK (company_id = app.cid() AND app.role() <> '');
--> statement-breakpoint
CREATE POLICY job_manage ON automation_job FOR ALL USING (company_id = app.cid() AND app.role() IN ('system', 'admin')) WITH CHECK (company_id = app.cid());
