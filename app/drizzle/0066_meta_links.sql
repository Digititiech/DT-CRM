-- Meta links, phase 1 steps 2 and 3. Two sign-ins at most per company and business: pages and Instagram ("social"),
-- and official WhatsApp, which has a sign-in of its own at Meta.
ALTER TABLE meta_connection ADD COLUMN family text NOT NULL DEFAULT 'social' CHECK (family IN ('social', 'whatsapp'));
--> statement-breakpoint
ALTER TABLE meta_connection DROP CONSTRAINT meta_connection_company_id_meta_user_id_key;
--> statement-breakpoint
ALTER TABLE meta_connection ADD CONSTRAINT meta_connection_user_uq UNIQUE (company_id, family, meta_user_id);
--> statement-breakpoint
-- What the customer shared with us at Meta, to choose from. Names and ids only, no tokens.
ALTER TABLE meta_connection ADD COLUMN available jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE meta_connection ADD CONSTRAINT meta_connection_removed_ck CHECK (status <> 'removed' OR (token_sealed IS NULL AND available = '[]'));
--> statement-breakpoint
-- Requests to delete a person's data that arrive from Meta. Only a hash of the person's id is kept, as proof.
CREATE TABLE meta_deletion (
  code text PRIMARY KEY,
  person_hash text NOT NULL,
  links_removed int NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
GRANT SELECT, INSERT ON meta_deletion TO dtcrm_app;
--> statement-breakpoint
ALTER TABLE meta_deletion ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY meta_deletion_all ON meta_deletion FOR ALL USING (app.role() = '') WITH CHECK (app.role() = '');
--> statement-breakpoint
-- Meta says a person took their permission back: every link made with it stops now, in whichever company, and each
-- company's log says so. Only callable outside a company (the signed callbacks).
CREATE FUNCTION app.meta_forget(uid text, why text) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE c record; n int := 0;
BEGIN
  IF app.role() <> '' THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR c IN SELECT id, company_id FROM meta_connection WHERE meta_user_id = uid AND status <> 'removed' LOOP
    UPDATE whatsapp_number SET status = 'disconnected' WHERE id IN (SELECT number_id FROM meta_asset WHERE connection_id = c.id AND status <> 'unlinked');
    UPDATE meta_asset SET status = 'unlinked', token_sealed = NULL, unlinked_at = now() WHERE connection_id = c.id AND status <> 'unlinked';
    UPDATE meta_connection SET status = 'removed', token_sealed = NULL, available = '[]', meta_user_name = NULL, connected_by = NULL WHERE id = c.id;
    INSERT INTO audit_log (company_id, entity, entity_id, action, data) VALUES (c.company_id, 'meta', c.id::text, 'meta.removed_at_meta', jsonb_build_object('why', why));
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.meta_forget(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.meta_forget(text, text) TO dtcrm_app;
--> statement-breakpoint
-- A feature missing from a company's switches counts as on, so it is switched off where the add-on is not included
-- (owner: an add-on for Basic and Professional, included in Complete and Partners).
UPDATE company SET features = features || '{"meta": false}'::jsonb WHERE plan IN ('basic', 'pro');
--> statement-breakpoint
UPDATE platform_setting SET value = (
  SELECT jsonb_object_agg(k, CASE WHEN k IN ('full', 'partner') AND jsonb_typeof(v->'features') = 'array' AND NOT v->'features' ? 'meta' THEN jsonb_set(v, '{features}', v->'features' || '["meta"]') ELSE v END)
  FROM jsonb_each(value) AS x(k, v)) WHERE key = 'plans' AND jsonb_typeof(value) = 'object' AND value <> '{}';
