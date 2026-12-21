-- Jalankan setelah database Supabase otp_dashboard dipindahkan atau dibuat.
-- Indeks tambahan untuk polling dan pencarian riwayat, tanpa menghapus data.
BEGIN;
CREATE INDEX IF NOT EXISTS audit_action_staff_idx
 ON otp_dashboard.audit_log (action, staff_id);
CREATE INDEX IF NOT EXISTS otp_requests_staff_created_idx
 ON otp_dashboard.otp_requests (staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS otp_requests_created_idx
 ON otp_dashboard.otp_requests (created_at DESC);
COMMIT;

-- Untuk memantau kapasitas, query baca saja:
SELECT pg_database_size(current_database()) AS database_bytes,
       pg_size_pretty(pg_database_size(current_database())) AS database_size;
