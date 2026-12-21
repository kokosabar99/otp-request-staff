-- Jalankan sekali sebelum deploy versi Kelola Data. Aman dijalankan ulang.
-- Tidak menghapus data atau mengubah staff yang sudah ada.
BEGIN;
ALTER TABLE otp_dashboard.staff ADD COLUMN IF NOT EXISTS archived_at timestamptz;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='otp_dashboard.staff'::regclass AND conname='archived_staff_inactive') THEN
  ALTER TABLE otp_dashboard.staff ADD CONSTRAINT archived_staff_inactive CHECK (archived_at IS NULL OR active=false);
 END IF;
END $$;
COMMIT;
