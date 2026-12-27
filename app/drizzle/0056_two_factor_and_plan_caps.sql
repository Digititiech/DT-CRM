-- Two-step sign-in (authenticator app) for accounts that turn it on.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS two_factor_enabled boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS two_factor (
  id text PRIMARY KEY,
  secret text NOT NULL,
  backup_codes text NOT NULL,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  verified boolean NOT NULL DEFAULT true,
  failed_verification_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS two_factor_user_idx ON two_factor (user_id);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON two_factor TO dtcrm_app;
--> statement-breakpoint
-- (owner, 2026-12-28) The top package is capped at 5 numbers and 20 users; more are paid extras.
-- Companies already on it keep their limits until their package is set again.
UPDATE platform_setting SET value = jsonb_set(value, '{full,limits}', coalesce(value #> '{full,limits}', '{}'::jsonb) || '{"users":20,"numbers":5}'::jsonb)
  WHERE key = 'plans' AND value ? 'full';
