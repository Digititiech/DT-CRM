-- Past-number records are never deleted (owner, 2026-12-25): cancel any pending removal.
UPDATE whatsapp_number SET deleting_at = NULL WHERE deleting_at IS NOT NULL;
