# OTP Request — SB PROJECT

Dashboard absensi staff dan pengelolaan OTP. Frontend responsif, backend Cloudflare Pages Functions (advanced mode), dan PostgreSQL Supabase. Tidak ada mode demo.

## Free Plan Supabase

Lihat [PANDUAN-FREE-PLAN.md](PANDUAN-FREE-PLAN.md) sebelum deploy. Versi ini mengurangi polling, payload berulang, dan pengambilan kode OTP. Untuk database Supabase yang sudah dimigrasikan, jalankan hanya `optimize-free-plan.sql` bila ingin menambahkan indeks. Tidak ada penghapusan riwayat otomatis.

## Build

Node.js 22 atau lebih baru:

```sh
npm ci
npm run check
npm test
npm run build
```

Output: `pages-dist`. `_worker.js` menangani `/api/*`; Pages melayani aset frontend.

## Cloudflare Pages

Hubungkan repository ini dengan proyek Pages bernama `otp-request-staff`.

- Production branch: `main`
- Framework preset: None
- Build command: `npm run build`
- Output directory: `pages-dist`
- Node version: 22

Atur variabel produksi di Cloudflare:

| Variabel | Tipe | Keterangan |
| --- | --- | --- |
| DATABASE_URL | Secret | Connection string PostgreSQL Supabase tujuan (lihat panduan migrasi) |
| OTP_ENCRYPTION_KEY | Secret | Kunci yang SAMA dengan dashboard aktif; jangan menggantinya jika akun OTP sudah diimpor |
| SETUP_TOKEN | Secret | Token setup acak; database yang sudah memiliki admin tidak perlu setup ulang |
| DB_SCHEMA | Text | `otp_dashboard`, sudah ditetapkan dalam wrangler.jsonc |

Jika database tujuan kosong dan tidak memindahkan data lama, jalankan seluruh `deploy-supabase.sql` di SQL Editor Supabase sebelum deploy. Jika memindahkan data dari Neon, pulihkan backup sebelum menjalankan SQL tersebut. Lihat [PANDUAN-SUPABASE.md](PANDUAN-SUPABASE.md). Skrip membuat atau memperbarui schema `otp_dashboard` dalam satu transaksi. Skrip juga mengaitkan akun aktif FAISAL SABARYANTO apabila akun Kapten Kasir tersebut ditemukan tepat satu dan belum ada pengecualian yang tersimpan. Untuk database baru, selesaikan setup akun terlebih dahulu dan jalankan kembali skrip bila perlu mengaitkan akun Faisal.

Alternatif deployment langsung setelah login Wrangler:

```sh
npm run deploy
```

Jangan commit password, token, QR autentikator, backup database, atau file `.dev.vars`. Semua koneksi database harus diberikan melalui secret Cloudflare atau environment variable lokal. Skrip migrasi lama menggunakan `NEON_URL` dan `SUPABASE_URL`; jangan jalankan ulang pada database produksi yang sudah dimigrasikan.

## Fitur

Clock In dalam WIB, rekap tanggal otomatis, tiga jenis akses OTP, impor QR/gambar/clipboard/kamera, ekspor transfer authenticator, notifikasi request, pengaturan cuti dan shift, dua tema dan PWA mobile. Kategori dapat disembunyikan per staff dan dihapus setelah akun aktifnya dikosongkan.

### Control Center

Kapten Kasir dan CS Line dapat mengubah visibilitas menu tiap role lewat ikon Control Center di samping pengubah tema. Setiap toggle langsung tersimpan. Pengaturan ini hanya mengatur tampilan menu. Izin akses data dan tindakan mengikuti role yang sudah berlaku.

### Kumpulan PK

CS Line, Kapten Kasir, dan CS LC dapat mengelola catatan bersama. Daftar menampilkan pembuat dan editor terakhir. Tombol Salin menyalin isi catatan saja.

### Kelola data lama dan arsip staff
Baca [PANDUAN-KELOLA-DATA.md](PANDUAN-KELOLA-DATA.md) untuk migrasi tambahan, aturan penghapusan permanen, dan sinkronisasi Whitelist/Daftar Staff.

### Liquid Glass
Tema glassmorphism gelap dengan prioritas kontras dan keterbacaan. Lihat [PANDUAN-TEMA-GLASS.md](PANDUAN-TEMA-GLASS.md).

### Izin singkat staff
Lihat [PANDUAN-IZIN.md](PANDUAN-IZIN.md) untuk migrasi, kuota per role, timer, dan pengelolaan jenis izin.
