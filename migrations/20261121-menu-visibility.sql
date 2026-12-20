ALTER TABLE app_setup
 ADD COLUMN IF NOT EXISTS menu_visibility jsonb NOT NULL DEFAULT '{}'::jsonb;
