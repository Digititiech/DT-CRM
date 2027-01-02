-- A phone works in one company at a time (owner, 2027-01-02). Before, the whole platform could hold a phone once, even after its
-- company had unlinked it, and a second link went through without its phone. Now: once per company, and a phone is taken only
-- while it is really linked somewhere else.
ALTER TABLE whatsapp_number DROP CONSTRAINT IF EXISTS whatsapp_number_phone_unique;
--> statement-breakpoint
ALTER TABLE whatsapp_number ADD CONSTRAINT whatsapp_number_company_phone_unique UNIQUE (company_id, phone);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS whatsapp_number_phone_idx ON whatsapp_number (phone);
--> statement-breakpoint
-- Why the last link was refused: in_use (another company) or own (another number here). Cleared by the next attempt.
ALTER TABLE whatsapp_number ADD COLUMN IF NOT EXISTS link_refused text;
--> statement-breakpoint
-- Gives a phone to a number of the caller's own company, or says why not. Never says who holds it.
-- A number elsewhere that dropped out less than 15 minutes ago still counts: a short outage must not cost a company its number.
CREATE OR REPLACE FUNCTION app.claim_phone(nid uuid, ph text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM whatsapp_number WHERE id = nid AND company_id = app.cid() AND status <> 'archive') THEN RETURN 'not_found'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('phone:' || ph));
  IF EXISTS (SELECT 1 FROM whatsapp_number WHERE company_id = app.cid() AND phone = ph AND id <> nid) THEN RETURN 'own'; END IF;
  IF EXISTS (
    SELECT 1 FROM whatsapp_number n JOIN company c ON c.id = n.company_id
    WHERE n.phone = ph AND n.company_id <> app.cid() AND n.device_id IS NOT NULL AND n.status <> 'archive'
      AND c.status NOT IN ('cancelled', 'archived') AND NOT c.is_demo
      AND (n.status = 'connected' OR n.last_status_at > now() - interval '15 minutes')) THEN RETURN 'in_use'; END IF;
  UPDATE whatsapp_number SET phone = ph WHERE id = nid AND phone IS DISTINCT FROM ph;
  RETURN 'ok';
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.claim_phone(uuid, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_phone(uuid, text) TO dtcrm_app;
