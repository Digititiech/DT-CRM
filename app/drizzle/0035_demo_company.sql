-- The demo account: sample data for showing and trying the platform; nothing leaves it.
ALTER TABLE company ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
