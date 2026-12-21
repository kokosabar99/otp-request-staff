ALTER TABLE otp_requests ADD COLUMN IF NOT EXISTS auto_approve_pending boolean NOT NULL DEFAULT false;
