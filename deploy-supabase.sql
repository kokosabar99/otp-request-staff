-- Jalankan seluruh file pada Supabase SQL Editor sebagai pemilik database.
BEGIN;
-- Blok SQL tunggal untuk SQL Editor Supabase. Salin seluruh isi file.
DO $$
DECLARE
 master_id uuid;
BEGIN
CREATE SCHEMA IF NOT EXISTS otp_dashboard;
SET LOCAL search_path TO otp_dashboard, public;

CREATE TABLE IF NOT EXISTS shifts (
 id uuid PRIMARY KEY, name text NOT NULL UNIQUE CHECK(length(name) BETWEEN 1 AND 80),
 start_time time NOT NULL, end_time time NOT NULL, tolerance integer NOT NULL DEFAULT 0 CHECK(tolerance BETWEEN 0 AND 180), active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS staff (
 id uuid PRIMARY KEY, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), username text NOT NULL UNIQUE,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('KAPTEN KASIR','CS LINE','CS LC','KASIR')),
 shift_id uuid REFERENCES shifts(id), active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS whitelist (
 id uuid PRIMARY KEY, name text NOT NULL UNIQUE, role text NOT NULL CHECK(role IN ('KAPTEN KASIR','CS LINE','CS LC','KASIR')),
 shift_id uuid REFERENCES shifts(id), registered boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS login_limits (
 key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 1, window_start timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS attendance (
 id uuid PRIMARY KEY, staff_id uuid NOT NULL REFERENCES staff(id), work_date date NOT NULL,
 shift_id uuid NOT NULL REFERENCES shifts(id), clock_in timestamptz NOT NULL DEFAULT now(), clock_out timestamptz,
 late_minutes integer NOT NULL DEFAULT 0, UNIQUE(staff_id,work_date)
);
CREATE TABLE IF NOT EXISTS categories (id uuid PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS otp_accounts (
 id uuid PRIMARY KEY, label text NOT NULL, issuer text NOT NULL DEFAULT '', owner_id uuid REFERENCES staff(id),
 category_id uuid NOT NULL REFERENCES categories(id), secret_encrypted text NOT NULL,
 algorithm text NOT NULL DEFAULT 'SHA-1' CHECK(algorithm IN ('SHA-1','SHA-256','SHA-512')),
 digits integer NOT NULL DEFAULT 6 CHECK(digits IN (6,8)), period integer NOT NULL DEFAULT 30 CHECK(period BETWEEN 15 AND 120),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS otp_requests (
 id uuid PRIMARY KEY, staff_id uuid NOT NULL REFERENCES staff(id), account_id uuid NOT NULL REFERENCES otp_accounts(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','expired','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
 decided_by uuid REFERENCES staff(id), decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS otp_pending_unique ON otp_requests(staff_id,account_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS audit_log (id uuid PRIMARY KEY, staff_id uuid REFERENCES staff(id), action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS app_setup (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton));
ALTER TABLE app_setup ADD COLUMN IF NOT EXISTS otp_auto_approve_by uuid REFERENCES staff(id);
CREATE INDEX IF NOT EXISTS att_date_idx ON attendance(work_date);
CREATE INDEX IF NOT EXISTS sess_expiry_idx ON sessions(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS whitelist_name_lower_idx ON whitelist(lower(name));

-- Jalankan sekali di SQL Editor Supabase sebelum memakai versi fitur cuti.
-- Aman dijalankan ulang; tidak mengubah shift atau menghapus riwayat staff.
CREATE TABLE IF NOT EXISTS staff_leaves (
 id uuid PRIMARY KEY,
 staff_id uuid NOT NULL REFERENCES staff(id),
 start_date date NOT NULL,
 end_date date NOT NULL,
 created_by uuid NOT NULL REFERENCES staff(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 cancelled_at timestamptz,
 CONSTRAINT leave_dates_ordered CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS staff_leaves_range_idx ON staff_leaves(staff_id,start_date,end_date) WHERE cancelled_at IS NULL;

-- Jalankan sebelum deploy versi 2.0. Tidak menghapus akun, OTP, atau riwayat.
ALTER TABLE staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE whitelist DROP CONSTRAINT IF EXISTS whitelist_role_check;
UPDATE staff SET role='KASIR' WHERE role='STAFF';
UPDATE whitelist SET role='KASIR' WHERE role='STAFF';
ALTER TABLE staff ADD CONSTRAINT staff_role_check CHECK(role IN ('CS LINE','KAPTEN KASIR','CS LC','KASIR'));
ALTER TABLE whitelist ADD CONSTRAINT whitelist_role_check CHECK(role IN ('CS LINE','KAPTEN KASIR','CS LC','KASIR'));
ALTER TABLE categories ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'owner';
ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_visibility_check;
ALTER TABLE categories ADD CONSTRAINT categories_visibility_check CHECK(visibility IN ('owner','all','managers'));
UPDATE categories SET visibility='all' WHERE upper(trim(name))='ALL STAFF';

ALTER TABLE otp_requests ADD COLUMN IF NOT EXISTS requester_hidden_at timestamptz;

-- Hide deleted categories without losing linked OTP/request history.
ALTER TABLE categories ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Explicit recipient audience for each OTP account.
IF NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'otp_accounts' AND column_name = 'audience'
 ) THEN
  ALTER TABLE otp_accounts ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'owner';
  UPDATE otp_accounts SET audience='all' WHERE audience='owner' AND owner_id IS NULL AND secret_encrypted NOT LIKE 'legacyhex$%';
 END IF;
ALTER TABLE otp_accounts DROP CONSTRAINT IF EXISTS otp_accounts_audience_check;
ALTER TABLE otp_accounts ADD CONSTRAINT otp_accounts_audience_check CHECK(audience IN ('owner','all','managers'));

ALTER TABLE otp_requests ADD COLUMN IF NOT EXISTS auto_approve_pending boolean NOT NULL DEFAULT false;
ALTER TABLE app_setup
 ADD COLUMN IF NOT EXISTS menu_visibility jsonb NOT NULL DEFAULT '{}'::jsonb;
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

-- Kaitkan akun Faisal yang sudah ada. Instalasi kosong dapat menyelesaikan setup dahulu.
 IF EXISTS (SELECT 1 FROM app_setup WHERE singleton AND menu_visibility ? '_masterAdminId') THEN
  RETURN;
 END IF;

 SELECT id INTO master_id
 FROM staff
 WHERE upper(btrim(name)) = 'FAISAL SABARYANTO'
   AND role = 'KAPTEN KASIR' AND active
   AND (SELECT count(*) FROM staff
        WHERE upper(btrim(name)) = 'FAISAL SABARYANTO'
          AND role = 'KAPTEN KASIR' AND active) = 1;

 IF master_id IS NOT NULL THEN
  UPDATE app_setup
  SET menu_visibility = jsonb_set(menu_visibility, '{_masterAdminId}', to_jsonb(master_id))
  WHERE singleton;
 END IF;
END;
$$;

-- Schema privat untuk backend. Jangan tambahkan otp_dashboard ke exposed schemas.
REVOKE ALL ON SCHEMA otp_dashboard FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA otp_dashboard FROM PUBLIC;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON SCHEMA otp_dashboard FROM anon;
  REVOKE ALL ON ALL TABLES IN SCHEMA otp_dashboard FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
  REVOKE ALL ON SCHEMA otp_dashboard FROM authenticated;
  REVOKE ALL ON ALL TABLES IN SCHEMA otp_dashboard FROM authenticated;
 END IF;
END;
$$;

-- Indexes for Free Plan dashboard polling; no historic data is deleted.
CREATE INDEX IF NOT EXISTS audit_action_staff_idx ON otp_dashboard.audit_log (action, staff_id);
CREATE INDEX IF NOT EXISTS otp_requests_staff_created_idx ON otp_dashboard.otp_requests (staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS otp_requests_created_idx ON otp_dashboard.otp_requests (created_at DESC);

COMMIT;


-- Staff removed from the active directory retains historical references.
ALTER TABLE otp_dashboard.staff ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE otp_dashboard.staff DROP CONSTRAINT IF EXISTS archived_staff_inactive;
ALTER TABLE otp_dashboard.staff ADD CONSTRAINT archived_staff_inactive CHECK (archived_at IS NULL OR active=false);
-- Single shared dashboard background; only the backend may access media.
CREATE TABLE IF NOT EXISTS otp_dashboard.dashboard_background (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 media_id uuid,
 mime_type text CHECK (mime_type IN ('image/jpeg','image/png','image/gif','image/webp','video/mp4','video/webm')),
 file_name text,
 byte_size integer NOT NULL DEFAULT 0 CHECK (byte_size BETWEEN 0 AND 5242880),
 media_data bytea,
 opacity integer NOT NULL DEFAULT 65 CHECK (opacity BETWEEN 0 AND 100),
 brightness integer NOT NULL DEFAULT 85 CHECK (brightness BETWEEN 25 AND 120),
 theme_preset text CHECK (theme_preset IN ('classic','christmas','new-year','lunar-new-year','eid','independence','custom')),
 theme_schedule jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(theme_schedule)='array' AND jsonb_array_length(theme_schedule)<=32),
 CHECK ((media_id IS NULL AND mime_type IS NULL AND file_name IS NULL AND byte_size=0 AND media_data IS NULL)
   OR (media_id IS NOT NULL AND mime_type IS NOT NULL AND file_name IS NOT NULL AND byte_size>0 AND media_data IS NOT NULL AND octet_length(media_data)=byte_size))
);
ALTER TABLE otp_dashboard.dashboard_background ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE otp_dashboard.dashboard_background FROM PUBLIC;
REVOKE ALL ON TABLE otp_dashboard.dashboard_background FROM anon, authenticated;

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

-- Add daily allowance to existing role rules without changing quotas or durations.
BEGIN;
SET LOCAL search_path TO otp_dashboard, public;
ALTER TABLE staff_permission_rules
 ADD COLUMN IF NOT EXISTS max_daily integer NOT NULL DEFAULT 4 CHECK (max_daily BETWEEN 0 AND 100);
-- Includes active and completed permissions; count by person and WIB start date.
CREATE INDEX IF NOT EXISTS staff_permission_daily_count_idx ON staff_permissions(staff_id,started_at);
COMMIT;

-- Keep today's usage count when a completed permission history is permanently deleted.
BEGIN;
SET LOCAL search_path TO otp_dashboard, public;
CREATE TABLE IF NOT EXISTS staff_permission_deleted_daily (
 staff_id uuid NOT NULL REFERENCES staff(id),
 work_date date NOT NULL,
 deleted_count integer NOT NULL CHECK (deleted_count > 0),
 PRIMARY KEY (staff_id,work_date)
);
ALTER TABLE staff_permission_deleted_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_permission_deleted_daily FROM PUBLIC;
DO $permission_deleted_security$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('REVOKE ALL ON staff_permission_deleted_daily FROM %I', r);
  END IF;
 END LOOP;
END;
$permission_deleted_security$;
COMMIT;
