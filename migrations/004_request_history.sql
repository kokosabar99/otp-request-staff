BEGIN;
ALTER TABLE otp_requests ADD COLUMN IF NOT EXISTS requester_hidden_at timestamptz;
ALTER TABLE otp_requests DROP CONSTRAINT IF EXISTS otp_requests_status_check;
ALTER TABLE otp_requests ADD CONSTRAINT otp_requests_status_check CHECK(status IN ('pending','approved','rejected','expired','cancelled'));
COMMIT;
