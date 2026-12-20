# OTP Request — SB PROJECT

Dashboard absensi staff dan pengelolaan OTP. Frontend responsif, backend Cloudflare Pages Functions (advanced mode), dan PostgreSQL Neon. Tidak ada mode demo.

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

Hubungkan repository ini dengan proyek Pages bernama `otpstaff`.

- Production branch: `main`
- Framework preset: None
- Build command: `npm run build`
- Output directory: `pages-dist`
- Node version: 22

Atur variabel produksi di Cloudflare:

| Variabel | Tipe | Keterangan |
| --- | --- | --- |
| DATABASE_URL | Secret | Database Neon tujuan yang sudah dimigrasi |
| OTP_ENCRYPTION_KEY | Secret | Kunci yang SAMA dengan dashboard aktif; jangan menggantinya jika akun OTP sudah diimpor |
| SETUP_TOKEN | Secret | Token setup acak; database yang sudah memiliki admin tidak perlu setup ulang |
| DB_SCHEMA | Text | `otp_dashboard`, sudah ditetapkan dalam wrangler.jsonc |

Di SQL Editor Neon, jalankan seluruh `deploy-neon.sql` satu kali sebelum deploy. Skrip membuat atau memperbarui schema `otp_dashboard` dalam satu transaksi. Skrip juga mengaitkan akun aktif FAISAL SABARYANTO apabila akun Kapten Kasir tersebut ditemukan tepat satu dan belum ada pengecualian yang tersimpan. Untuk database baru, selesaikan setup akun terlebih dahulu dan jalankan kembali skrip bila perlu mengaitkan akun Faisal.

Alternatif deployment langsung setelah login Wrangler:

```sh
npm run deploy
```

Jangan commit password, token, QR autentikator, backup database, atau file `.dev.vars`.

## Fitur

Clock In dalam WIB, rekap tanggal otomatis, tiga jenis akses OTP, impor QR/gambar/clipboard/kamera, ekspor transfer authenticator, notifikasi request, pengaturan cuti dan shift, dua tema dan PWA mobile. Kategori dapat disembunyikan per staff dan dihapus setelah akun aktifnya dikosongkan.

### Control Center

Kapten Kasir dan CS Line dapat mengubah visibilitas menu tiap role lewat ikon Control Center di samping pengubah tema. Setiap toggle langsung tersimpan. Pengaturan ini hanya mengatur tampilan menu. Izin akses data dan tindakan mengikuti role yang sudah berlaku.

### Kumpulan PK

CS Line, Kapten Kasir, dan CS LC dapat mengelola catatan bersama. Daftar menampilkan pembuat dan editor terakhir. Tombol Salin menyalin isi catatan saja.
