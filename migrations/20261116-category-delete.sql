ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
