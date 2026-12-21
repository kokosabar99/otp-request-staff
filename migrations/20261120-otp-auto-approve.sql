ALTER TABLE app_setup ADD COLUMN IF NOT EXISTS otp_auto_approve_by uuid REFERENCES staff(id);
