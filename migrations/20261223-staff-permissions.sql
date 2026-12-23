-- Jalankan sekali di SQL Editor Supabase/Neon sebelum deploy versi IZIN.
BEGIN;
SET LOCAL search_path TO otp_dashboard, public;
-- Izin singkat staff; berbeda dari jadwal cuti.
CREATE TABLE IF NOT EXISTS staff_permission_rules (
 role text PRIMARY KEY CHECK (role IN ('CS LINE','KAPTEN KASIR','CS LC','KASIR')),
 max_concurrent integer NOT NULL CHECK (max_concurrent BETWEEN 0 AND 500),
 max_minutes integer NOT NULL CHECK (max_minutes BETWEEN 1 AND 240)
);
INSERT INTO staff_permission_rules(role,max_concurrent,max_minutes)
VALUES ('CS LINE',1,10),('KAPTEN KASIR',1,10),('CS LC',1,10),('KASIR',1,10)
ON CONFLICT (role) DO NOTHING;

CREATE TABLE IF NOT EXISTS staff_permission_types (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
 active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_permission_type_name_idx ON staff_permission_types(lower(btrim(name)));
-- Stable IDs: running this seed again does not restore renamed/disabled choices.
INSERT INTO staff_permission_types(id,name) VALUES
 ('297b9b19-2d21-422e-a36f-b824f4070001','Merokok'),
 ('297b9b19-2d21-422e-a36f-b824f4070002','Ambil makan'),
 ('297b9b19-2d21-422e-a36f-b824f4070003','Toilet')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS staff_permissions (
 id uuid PRIMARY KEY,
 staff_id uuid NOT NULL REFERENCES staff(id),
 staff_name text NOT NULL,
 role text NOT NULL REFERENCES staff_permission_rules(role),
 type_id uuid NOT NULL REFERENCES staff_permission_types(id),
 type_name text NOT NULL,
 max_minutes integer NOT NULL CHECK (max_minutes BETWEEN 1 AND 240),
 started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 ended_at timestamptz,
 ended_by uuid REFERENCES staff(id),
 ended_by_name text,
 CHECK (ended_at IS NULL OR ended_at >= started_at),
 CHECK ((ended_at IS NULL AND ended_by IS NULL AND ended_by_name IS NULL) OR
        (ended_at IS NOT NULL AND ended_by IS NOT NULL AND ended_by_name IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_permission_one_active_idx ON staff_permissions(staff_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS staff_permission_active_role_idx ON staff_permissions(role) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS staff_permission_history_idx ON staff_permissions(started_at DESC) WHERE ended_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS staff_permission_person_history_idx ON staff_permissions(staff_id,started_at DESC) WHERE ended_at IS NOT NULL;

-- Private server-side tables. The existing owner/Postgres backend accesses these.
ALTER TABLE staff_permission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_permission_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_permission_rules,staff_permission_types,staff_permissions FROM PUBLIC;
DO $permission_security$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('REVOKE ALL ON staff_permission_rules,staff_permission_types,staff_permissions FROM %I', r);
  END IF;
 END LOOP;
END;
$permission_security$;
COMMIT;
