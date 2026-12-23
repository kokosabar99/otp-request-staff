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
