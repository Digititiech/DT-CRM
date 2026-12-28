-- The support address customers see (owner, 2026-12-28). Only the old address is replaced; one typed since stays.
UPDATE platform_setting SET value = jsonb_set(value, '{general,supportEmail}', '"support@dtcrm.cloud"')
WHERE key = 'config' AND value #>> '{general,supportEmail}' = 'digititech.com@gmail.com';
