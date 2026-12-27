-- Several GoHighLevel locations can be imported into one company: each job keeps its location's name,
-- and the message export remembers how far it got per location, not per company.
ALTER TABLE import_job ADD COLUMN IF NOT EXISTS location_name text;
--> statement-breakpoint
INSERT INTO setting (company_id, key, value)
  SELECT s.company_id, 'ghl_import_messages:' || j.location_id, s.value
  FROM setting s
  JOIN LATERAL (SELECT location_id FROM import_job WHERE company_id = s.company_id AND steps ? 'messages' ORDER BY created_at DESC LIMIT 1) j ON true
  WHERE s.key = 'ghl_import_messages'
  ON CONFLICT (company_id, key) DO NOTHING;
