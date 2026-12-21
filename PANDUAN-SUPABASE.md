# Panduan perpindahan Neon → Supabase — OTP Staff

Backend tetap Cloudflare Pages. Frontend, otorisasi, format penyimpanan OTP, dan schema PostgreSQL `otp_dashboard` tidak berubah. Driver PostgreSQL menggantikan driver Neon; tidak membutuhkan Supabase anon key, service_role key atau Supabase Auth.

## 1. Siapkan database Supabase

- Buka proyek Supabase `vrvxprgxcoshmmocvhus`.
- Untuk database baru tanpa data lama: buka **SQL Editor**, salin seluruh isi `deploy-supabase.sql`, lalu jalankan. Jangan jalankan ulang setup admin jika sudah memindahkan data lama.
- Jika data dari Neon harus dipertahankan, lakukan langkah 2 **sebelum** menjalankan SQL deploy pada tujuan kosong. Jangan membuat tabel kosong terlebih dahulu jika akan memulihkan dump lengkap.
- Jangan menambahkan schema `otp_dashboard` ke daftar exposed schemas pada pengaturan Data API Supabase. Dashboard mengakses PostgreSQL hanya melalui backend.
- Password database tidak disertakan di ZIP ini. Reset password yang pernah dibagikan, lalu gunakan password baru dari Supabase.

## 2. Pindahkan database lama (opsional, bila ada data Neon)

Ganti koneksi saja **tidak** menyalin user, absensi, request, kategori, catatan dan OTP. Untuk menyalin data, gunakan `pg_dump` dan `pg_restore` dari komputer yang dapat terhubung ke kedua database, pada jendela maintenance. Gunakan PostgreSQL client versi yang kompatibel dengan server sumber (setidaknya versi major yang sama).

1. Simpan backup lingkungan lama (termasuk `OTP_ENCRYPTION_KEY` yang aktif) secara privat. Jangan mengganti key tersebut bila mempertahankan OTP.
2. Hentikan sementara penulisan dashboard lama agar backup tidak kehilangan perubahan.
3. Jalankan perintah di bawah dengan connection string lama dari Neon dan connection string **Direct** atau **Session pooler** dari Supabase. Untuk URL yang mengandung karakter khusus pada password, gunakan URL yang sudah di-encode. Jangan ketik password mentah di Git, shell history, screenshot, atau frontend.

Contoh Bash (Linux/macOS/Git Bash):

```bash
read -rsp "Neon connection URL: " NEON_URL; echo
read -rsp "Supabase connection URL: " SUPABASE_URL; echo
pg_dump --dbname="$NEON_URL" --schema=otp_dashboard \
  --format=custom --no-owner --no-privileges --file=otp_dashboard.backup
pg_restore --dbname="$SUPABASE_URL" \
  --no-owner --no-privileges --exit-on-error --single-transaction otp_dashboard.backup
unset NEON_URL SUPABASE_URL
```

Jalankan restore hanya ke tujuan kosong. Bila schema/tabel sudah ada, jangan menambahkan `--clean` atau menghapus tabel sembarangan. Buat backup tujuan dan tentukan strategi penggabungan atau tujuan kosong yang baru. Sesudah restore, jalankan seluruh `deploy-supabase.sql` di SQL Editor agar migrasi fitur terbaru lengkap. Verifikasi jumlah baris source dan destination pada setiap tabel, login, absensi, dan izin OTP sebelum cutover. Simpan backup privat (berisi data sensitif), jangan commit ke Git.

## 3. Ubah pengaturan Cloudflare Pages

Buka Workers & Pages → proyek `otpstaff` → Settings → Variables and Secrets → Production. Pertahankan pengaturan existing dan ganti:

| Nama | Nilai |
| --- | --- |
| DATABASE_URL | Connection string PostgreSQL Supabase, sebagai **Secret** |
| DB_SCHEMA | `otp_dashboard` (sudah ada di wrangler.jsonc) |
| OTP_ENCRYPTION_KEY | Secret **lama**, sama persis jika data OTP dipindahkan |
| SETUP_TOKEN | Secret existing atau token setup baru untuk database baru |

Untuk `DATABASE_URL`, buka menu **Connect** di Supabase. Direct connection untuk proyek ini memiliki format:

```
postgresql://postgres:PASSWORD_BARU@db.vrvxprgxcoshmmocvhus.supabase.co:5432/postgres?sslmode=require
```

Jika Direct connection tidak dapat diakses melalui jaringan IPv6 atau terjadi timeout, pilih **Transaction pooler** (port 6543) pada Connect. Salin username dan hostname persis dari dashboard Supabase: username pooler berbeda dari direct connection. Pooler cocok untuk backend serverless dan driver tidak memakai named prepared statements. Gunakan **Session pooler** (port 5432) untuk pemindahan backup jika Direct connection tidak tersedia.

Adapter menggunakan koneksi TLS dan menutup koneksi PostgreSQL setelah request selesai. Password tidak ada di browser atau file JS frontend. Jika melakukan pengujian lokal dengan Node.js dan membutuhkan CA tambahan, atur secret opsional `DATABASE_CA_CERT` dari CA resmi proyek Supabase, jangan menonaktifkan verifikasi TLS.

## 4. Build dan deploy ulang

- Upload isi folder ini ke repo GitHub yang digunakan Cloudflare Pages.
- Framework preset: None.
- Build command: `npm run build`.
- Build output directory: `pages-dist`.
- Node.js: 22 atau lebih baru.
- Lakukan deploy ulang setelah secret diganti.

Untuk pengujian lokal:

```bash
npm ci
npm run check
npm test
npm run build
npx wrangler pages dev pages-dist
```

Jika membutuhkan akses database untuk uji lokal, buat `.dev.vars` (diabaikan Git) dari `.env.example`, isi secret pribadi, lalu hapus setelah pengujian.

## 5. Verifikasi setelah deploy

- Buka `/api/health`: `configured: true` hanya berarti konfigurasi tersedia, bukan jaminan koneksi.
- Login dengan akun existing (atau setup pertama kali bila database memang baru).
- Coba menu staff, absensi, kategori, request, dan PK sesuai role yang berhak.
- Pastikan staff dan riwayat lama ada, jika backup dipindahkan.
- Jika gagal, cek Logs Cloudflare dan status koneksi di dashboard Supabase. Jangan tampilkan URL database penuh di log atau laporan.
- Pertahankan Neon dan backup lama sampai verifikasi berhasil; jangan hapus database sumber sebelum cutover selesai.
