CREATE TABLE "notification_pref" (
	"user_id" text PRIMARY KEY NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"push" text DEFAULT 'all' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"device" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "pushed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_pref" ADD CONSTRAINT "notification_pref_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_pref" ADD CONSTRAINT "notification_pref_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_subscription_user_idx" ON "push_subscription" USING btree ("company_id","user_id");--> statement-breakpoint
-- Old notifications are never pushed.
UPDATE notification SET pushed_at = now() WHERE pushed_at IS NULL;
--> statement-breakpoint
CREATE INDEX notification_unpushed_idx ON notification (company_id, created_at) WHERE pushed_at IS NULL;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscription, notification_pref TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE push_subscription ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notification_pref ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY push_subscription_all ON push_subscription FOR ALL
  USING (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'))
  WITH CHECK (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'));
--> statement-breakpoint
CREATE POLICY notification_pref_all ON notification_pref FOR ALL
  USING (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'))
  WITH CHECK (company_id = app.cid() AND (user_id = app.uid() OR app.role() = 'system'));
--> statement-breakpoint
-- A browser re-subscribing (e.g. a shared phone after another user signed in) takes the endpoint over.
CREATE OR REPLACE FUNCTION app.release_push_endpoint(ep text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS
$$ DELETE FROM push_subscription WHERE endpoint = ep $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.release_push_endpoint(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.release_push_endpoint(text) TO dtcrm_app;
