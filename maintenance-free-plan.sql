-- Read-only by default. Jalankan untuk melihat kondisi database.
SELECT pg_size_pretty(pg_database_size(current_database())) AS database_size,
       (SELECT count(*) FROM otp_dashboard.sessions WHERE expires_at<=now()) AS expired_sessions,
       (SELECT count(*) FROM otp_dashboard.login_limits WHERE window_start<now()-interval '7 days') AS stale_login_limits;

-- OPTIONAL: hanya jalankan kedua DELETE berikut jika Anda memang ingin
-- membersihkan session yang SUDAH tidak berlaku dan penghitung rate-limit
-- yang SUDAH lama kedaluwarsa. Ini tidak menghapus akun, absensi, riwayat OTP,
-- audit log, maupun session yang masih aktif.
-- BEGIN;
-- DELETE FROM otp_dashboard.sessions WHERE expires_at<=now();
-- DELETE FROM otp_dashboard.login_limits WHERE window_start<now()-interval '7 days';
-- COMMIT;
