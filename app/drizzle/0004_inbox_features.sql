CREATE TABLE "conversation_star" (
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"user_id" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_star_user_id_conversation_id_pk" PRIMARY KEY("user_id","conversation_id")
);
--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "reply_to_id" uuid;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "forwarded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "mentions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation_star" ADD CONSTRAINT "conversation_star_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_star" ADD CONSTRAINT "conversation_star_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_star" ADD CONSTRAINT "conversation_star_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_reply_to_id_message_id_fk" FOREIGN KEY ("reply_to_id") REFERENCES "public"."message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_scheduled_idx" ON "message" USING btree ("status","scheduled_at");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON conversation_star TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE conversation_star ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY star_own ON conversation_star FOR ALL
  USING (company_id = app.cid() AND user_id = app.uid())
  WITH CHECK (company_id = app.cid() AND user_id = app.uid() AND app.can_see_contact((SELECT contact_id FROM conversation WHERE id = conversation_id)));
--> statement-breakpoint
-- Owner changes: managers and the system always; an employee may claim an
-- unowned customer for themselves (team inbox) or hand their own customer over.
CREATE OR REPLACE FUNCTION app.guard_contact_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id AND NOT app.privileged()
     AND NOT (OLD.owner_user_id IS NULL AND NEW.owner_user_id = app.uid())
     AND NOT (OLD.owner_user_id = app.uid() AND NEW.owner_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'only managers can change the owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
