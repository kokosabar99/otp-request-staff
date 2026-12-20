BEGIN;
ALTER TABLE otp_accounts ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'owner';
ALTER TABLE otp_accounts DROP CONSTRAINT IF EXISTS otp_accounts_audience_check;
ALTER TABLE otp_accounts ADD CONSTRAINT otp_accounts_audience_check CHECK(audience IN ('owner','all','managers'));
UPDATE otp_accounts SET audience='all' WHERE audience='owner' AND owner_id IS NULL AND secret_encrypted NOT LIKE 'legacyhex$%';
COMMIT;
