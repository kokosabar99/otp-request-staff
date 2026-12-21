# Kelola Data — OTP Staff + Supabase Free Plan

## Deploy
1. Gunakan ZIP ini sebagai pengganti versi free plan sebelumnya. Struktur folder `otpstaff-main/` tetap sama.
2. Pada proyek Supabase OTP STAFF yang digunakan saat pengerjaan, kolom `otp_dashboard.staff.archived_at` sudah ditambahkan dan diverifikasi, tanpa menghapus data. Untuk database lain, jalankan `migrations/20261222-data-management.sql` di SQL Editor sebelum deploy.
3. Gunakan konfigurasi Cloudflare Pages yang sudah berjalan. Pertahankan seluruh environment variable, termasuk DATABASE_URL, DB_SCHEMA (otp_dashboard), OTP_ENCRYPTION_KEY, SETUP_TOKEN dan LEGACY_OTP_ENCRYPTION_KEY jika digunakan. Jangan memasukkan kredensial ke dalam repository. Build command: `npm run build`; build output: `pages-dist`.
4. Deploy, login sebagai KAPTEN KASIR atau CS LINE, lalu buka menu **KELOLA DATA**. Pada mobile menu ini ada di Menu dashboard.
5. Untuk keamanan, lakukan backup sebelum penghapusan massal. Fitur penghapusan tidak membuat backup otomatis.

## Kelola Data
- Pilih batas tanggal dalam WIB. Contoh 22-11-2026 berarti data sebelum awal 22 November; tanggal 22 November tidak ikut.
- Klik Hitung ulang. Total adalah jumlah aktual tabel aplikasi. Kolom Bisa dihapus hanya berisi data yang memenuhi aturan.
- Klik Hapus permanen di baris yang dipilih dan konfirmasi jumlah. Jika jumlah berubah sejak preview, server menolak penghapusan; klik Hitung ulang.
- Data yang dihapus benar-benar dihapus dari schema aktif, bukan hanya disembunyikan.
- Staff/Whitelist dan Kumpulan PK sudah memiliki pengelolaan masing-masing. Konfigurasi sistem dilindungi. Schema `public` berisi arsip historis hasil migrasi dan tidak termasuk tindakan pembersihan rutin.
- Menu hanya dapat digunakan oleh KAPTEN KASIR / CS LINE. Backend memvalidasi role, tanggal, konfirmasi dan scope; perubahan Control Center tidak membuat role staff biasa bisa mengakses endpoint admin.

| Data | Batas penghapusan |
|---|---|
| Request OTP | Sebelum tanggal pilihan, tidak menghapus request atau persetujuan yang masih berlaku dari Kelola Data. Menu riwayat OTP tetap mendukung penghapusan per baris/rentang tanggal. |
| Rekap harian | Sebelum tanggal pilihan, tidak menghapus absensi hari ini dari Kelola Data. Menu Rekap tetap mendukung penghapusan per baris/rentang tanggal. |
| Riwayat cuti | Sudah berakhir atau dibatalkan sebelum batas tanggal. |
| Log aktivitas | Sebelum batas tanggal; penanda internal shift dan OTP yang masih digunakan dipertahankan. |
| Sesi login | Hanya sesi kedaluwarsa. |
| Batas login | Hanya catatan lebih lama dari 1 hari. |
| Akun OTP | Nonaktif dan tidak memiliki riwayat request. Tandai nonaktif di Kelola OTP terlebih dahulu. |
| Kategori OTP | Sudah diarsipkan dan tidak memiliki akun OTP. Bersihkan akun yang memenuhi syarat terlebih dahulu. |
| Shift | Nonaktif dan tidak memiliki referensi staff, whitelist, atau absensi. |

Penghapusan baris dapat membuat ruang tersedia untuk penggunaan kembali oleh PostgreSQL; ukuran fisik tidak selalu turun seketika. Menu ini tidak menjalankan VACUUM FULL atau upgrade plan.

## Penghapusan staff
- Hapus melalui Whitelist atau tombol tong sampah di Staff.
- Whitelist langsung terhapus dari database. Staff diarsipkan (`active=false`, `archived_at` diisi) dan tidak muncul lagi di Daftar Staff, roster, atau pilihan staff aktif.
- Semua sesi staff dicabut dan login berikutnya ditolak. Request pending dibatalkan, tetapi record tidak dihapus. Jika staff pemilik pengaturan Auto Approve, pengaturan tersebut dinonaktifkan.
- Riwayat request OTP, absensi, akun OTP dan cuti tetap tersimpan; nama staff lama tetap bisa ditampilkan pada rekap. Staff arsip tidak dapat diedit/diaktifkan dari menu staff biasa. Nama/username lama tetap dicadangkan untuk mencegah identitas ganda; pemulihan akun arsip belum memiliki tombol.
- Akun sendiri dan Admin Master dilindungi. Jika nama whitelist cocok dengan beberapa akun, penghapusan ditolak agar tidak mengarsipkan orang yang salah. Staff yang hanya ada di daftar (tanpa whitelist) dapat dihapus dari Daftar Staff.
- Tes lokal menguji hak akses, penghapusan sebenarnya, penjagaan foreign key, preview, sesi login, dan sinkronisasi whitelist/staff menggunakan PostgreSQL PGlite. Tidak ada penghapusan data produksi sebagai bagian pengerjaan ini.

## Saran rutin Free Plan
Bersihkan sesi kedaluwarsa dan catatan batas login melalui menu bila diperlukan. Lihat log aktivitas lama, lalu hapus hanya sesuai masa retensi yang Anda pilih. Simpan riwayat OTP dan rekap jika masih dibutuhkan. Batas kuota dan penggunaan aktual tetap perlu dipantau di Supabase Dashboard.
