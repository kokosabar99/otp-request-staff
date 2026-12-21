-- Jalankan sekali di SQL Editor Supabase sebelum memakai versi fitur cuti.
-- Aman dijalankan ulang; tidak mengubah shift atau menghapus riwayat staff.
BEGIN;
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
COMMIT;
