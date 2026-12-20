BEGIN;
CREATE TABLE IF NOT EXISTS pk_categories (
 id uuid PRIMARY KEY,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX IF NOT EXISTS pk_categories_name_unique ON pk_categories (lower(name));

CREATE TABLE IF NOT EXISTS pk_notes (
 id uuid PRIMARY KEY,
 category_id uuid NOT NULL REFERENCES pk_categories(id),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
 body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 15000),
 created_by_name text NOT NULL,
 edited_by_name text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pk_notes_category_idx ON pk_notes (category_id);
COMMIT;
