ALTER TABLE "contact" ADD COLUMN "dnd" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "dnd_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "consent" jsonb;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "last_activity_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "contact_company_activity_idx" ON "contact" USING btree ("company_id","last_activity_at");--> statement-breakpoint
-- Last activity = newest of: last message, last request change, record update.
UPDATE contact c SET last_activity_at = greatest(
  c.updated_at,
  (SELECT max(v.last_message_at) FROM conversation v WHERE v.contact_id = c.id),
  (SELECT max(w.last_activity_at) FROM work_item w WHERE w.contact_id = c.id)
);
--> statement-breakpoint
-- Keep it fresh from messages and request changes.
CREATE OR REPLACE FUNCTION app.touch_contact_from_conversation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.last_message_at IS NOT NULL THEN
    UPDATE contact SET last_activity_at = greatest(coalesce(last_activity_at, NEW.last_message_at), NEW.last_message_at) WHERE id = NEW.contact_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER conversation_touch_contact AFTER INSERT OR UPDATE OF last_message_at ON conversation
  FOR EACH ROW EXECUTE FUNCTION app.touch_contact_from_conversation();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.touch_contact_from_work_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.last_activity_at IS NOT NULL THEN
    UPDATE contact SET last_activity_at = greatest(coalesce(last_activity_at, NEW.last_activity_at), NEW.last_activity_at) WHERE id = NEW.contact_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER work_item_touch_contact AFTER INSERT OR UPDATE OF last_activity_at ON work_item
  FOR EACH ROW EXECUTE FUNCTION app.touch_contact_from_work_item();
