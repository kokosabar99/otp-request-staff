-- Add daily allowance to existing role rules without changing quotas or durations.
BEGIN;
SET LOCAL search_path TO otp_dashboard, public;
ALTER TABLE staff_permission_rules
 ADD COLUMN IF NOT EXISTS max_daily integer NOT NULL DEFAULT 4 CHECK (max_daily BETWEEN 0 AND 100);
-- Includes active and completed permissions; count by person and WIB start date.
CREATE INDEX IF NOT EXISTS staff_permission_daily_count_idx ON staff_permissions(staff_id,started_at);
COMMIT;
