-- A nullable preset preserves existing uploaded backgrounds. NULL means:
-- custom when media exists, otherwise classic. No existing media is removed.
ALTER TABLE otp_dashboard.dashboard_background
 ADD COLUMN IF NOT EXISTS theme_preset text
 CHECK (theme_preset IN ('classic','christmas','new-year','lunar-new-year','eid','independence','custom'));
