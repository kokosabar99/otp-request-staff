# OTP Staff — Optimasi Supabase Free Plan

## Tujuan
Mempertahankan fitur lama dengan penggunaan database lebih hemat. Tidak ada biaya tambahan yang diaktifkan oleh source code ini; batas Supabase tetap berlaku dan hasil aktual bergantung pada jam online, jumlah tab, aktivitas operasi dan pemakaian layanan lain dalam organisasi.

Pada pemeriksaan Supabase OTP STAFF tanggal 22 Desember 2026, database PostgreSQL berukuran 14.087.859 byte (sekitar 14,1 MB atau 2,8% dari 500 MB). Total tabel aplikasi beserta indeks 2.359.296 byte; terdapat 31 staff aktif (10 pengelola dan 21 CS LC). Data migrasi tetap dipertahankan.

## Yang berubah
| Proses | Sebelumnya | Versi hemat |
| --- | --- | --- |
| Refresh seluruh state | 20 detik | Dashboard/absensi/shift 180 detik, live chat 90 detik, menu lain 300 detik; berhenti saat tab tersembunyi |
| Metadata akun OTP | Dikirim setiap refresh | Checksum metadata dalam DB; jika tidak berubah, database hanya mengirim versi singkat |
| Request OTP aktif | 4 detik | Tetap 4 detik selama request pending/approved belum kedaluwarsa (termasuk tab background) |
| Request pengelola saat idle | 4 detik | 12 detik saat aktif, 25 detik ketika tab tersembunyi; notifikasi masih diperbarui pada polling tersebut |
| Staff tanpa request aktif | 4 detik | 60 detik saat menu Request terbuka; dihentikan jika tidak membuka menu tersebut atau tab tersembunyi |
| Data request tidak berubah | Semua request dikirim terus | Checksum dibuat di PostgreSQL, payload tidak dikirim ulang jika identik |
| Kode OTP pengelola | Semua akun aktif diminta ulang sekitar setiap 4 detik saat diperlukan | Hanya akun yang tampak / dekat viewport dan sudah habis masa berlaku atau belum dimuat. Countdown tetap lokal tiap detik |
| Pelepasan shift cuti | Transaksi locking pada setiap API | Transaksi hanya jika terdapat jadwal cuti yang belum dilepas |
| Koneksi gagal | Poll berulang terus | Backoff terbatas untuk request; sesi kedaluwarsa kembali ke login |

Perubahan atau aksi pengguna tetap memicu pembaruan langsung. Update dari perangkat lain pada menu yang tidak kritis dapat muncul sesuai interval baru; pengguna dapat memuat ulang halaman untuk pembaruan langsung. Request aktif tetap diperiksa 4 detik dan aturan sisa durasi OTP tidak berubah. Tidak ada cache data rahasia dalam penyimpanan browser atau CDN.

## Deploy
1. Gunakan ZIP ini sebagai pengganti source code di GitHub, dengan struktur folder awal.
2. Karena data telah dipindah, jangan reset Supabase atau membuat ulang database. Di SQL Editor, jalankan `optimize-free-plan.sql` sekali jika ingin indeks tambahan. Skrip aman diulang dan tidak menghapus catatan. Indeks sedikit menambah penyimpanan, namun mengurangi pemindaian data seiring pertumbuhan riwayat. Jalankan ketika beban rendah.
3. Di Cloudflare Pages Production Variables and Secrets, gunakan connection string **Shared pooler / Transaction mode (6543)** dari menu Connect Supabase untuk serverless. Jangan mengaktifkan dedicated IPv4 add-on. Salin username/hostname persis dari Supabase. Session pooler (5432) tetap merupakan alternatif untuk koneksi sesi, tetapi transaksi lebih sesuai untuk request pendek. Adapter PostgreSQL tidak memakai named prepared statements.
4. Pertahankan `DB_SCHEMA=otp_dashboard` dan `OTP_ENCRYPTION_KEY` lama (juga `LEGACY_OTP_ENCRYPTION_KEY` jika sebelumnya dipakai). Simpan password hanya dalam Secret `DATABASE_URL`, jangan di Git. Ganti password database yang sudah pernah terungkap.
5. Redeploy (build `npm run build`, output `pages-dist`). Uji login, Clock In, request dan approval OTP, dashboard, live-chat, serta kelola OTP. Muat ulang browser setelah deploy agar kode terbaru digunakan.

## Monitoring
- Dashboard Supabase → Usage: pantau database size dan egress bulanan. Batas Free pada saat panduan dibuat: 500 MB database dan 5 GB egress uncached. Kuota cached egress terpisah tidak berarti query PostgreSQL otomatis mendapat cache.
- Target internal konservatif: mulai evaluasi ketika database mencapai 350 MB atau egress 3,5 GB dalam satu siklus. Ini target operasional, bukan batas resmi.
- Tutup tab atau dashboard yang tidak digunakan, terutama menu Kelola OTP di perangkat pengelola.
- Pemeriksaan awal menemukan 475 session kedaluwarsa dari 493 session dan 154 login-limit berumur lebih dari 7 hari. File `maintenance-free-plan.sql` menyediakan pemeriksaan dan instruksi opsional untuk membersihkan hanya record teknis kedaluwarsa, bukan riwayat. Tidak dijalankan otomatis. Jangan menghapus log audit, riwayat OTP, data staff atau absensi hanya demi penghematan. Jika ukuran data bertambah besar, buat backup dan tentukan kebijakan retensi terlebih dahulu.
- Pemakaian aktual belum dapat dijamin di bawah 5 GB tanpa metrik setelah deploy. Jika mencapai batas, layanan Free dapat dibatasi atau dipause; pantau secara rutin. Project Free juga dapat dipause setelah sekitar satu minggu tidak aktif.

## Pemeriksaan lokal
```sh
npm ci
npm run check
npm run build
npm test
```
