ALTER TABLE "company" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "purge_at" timestamp with time zone;--> statement-breakpoint
-- A company admin may delete an employee who has no records (checked in the app).
CREATE POLICY user_delete ON "user" FOR DELETE
  USING (company_id = app.cid() AND app.role() IN ('admin', 'system') AND platform_role IS NULL);
--> statement-breakpoint
GRANT DELETE ON "user" TO dtcrm_app;
