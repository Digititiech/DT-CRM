CREATE TABLE "whatsapp_lid" (
	"company_id" uuid DEFAULT app.cid() NOT NULL,
	"lid" text NOT NULL,
	"phone" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_lid_company_id_lid_pk" PRIMARY KEY("company_id","lid")
);
--> statement-breakpoint
ALTER TABLE "whatsapp_number" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_number" ADD COLUMN "history_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "whatsapp_number" ADD COLUMN "history_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "whatsapp_lid" ADD CONSTRAINT "whatsapp_lid_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_lid TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE whatsapp_lid ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE whatsapp_lid FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lid_system ON whatsapp_lid FOR ALL USING (company_id = app.cid() AND app.role() IN ('system', 'admin')) WITH CHECK (company_id = app.cid() AND app.role() IN ('system', 'admin'));
