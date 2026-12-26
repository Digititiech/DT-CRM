-- Complete isolation between companies (owner, 2026-12-27): a WhatsApp event belongs to the
-- company whose LIVE number row holds that device. Past-number (archive) rows never match, a
-- known device id never falls back to a phone match, and a phone shared by two companies matches none.
CREATE OR REPLACE FUNCTION app.company_of_number(did text, ph text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT CASE
    WHEN did IS NOT NULL THEN
      (SELECT company_id FROM whatsapp_number WHERE device_id = did AND status <> 'archive' LIMIT 1)
    WHEN ph IS NOT NULL THEN
      (SELECT CASE WHEN count(DISTINCT company_id) = 1 THEN min(company_id::text)::uuid END
         FROM whatsapp_number WHERE phone = ph AND status <> 'archive')
  END
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.company_of_number(text, text) TO dtcrm_app;
