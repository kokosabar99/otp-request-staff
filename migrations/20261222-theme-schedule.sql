-- Additive, private schedule metadata; existing media and presets remain unchanged.
ALTER TABLE otp_dashboard.dashboard_background
 ADD COLUMN IF NOT EXISTS theme_schedule jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK (jsonb_typeof(theme_schedule)='array' AND jsonb_array_length(theme_schedule)<=32);
