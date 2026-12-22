# Background global — Liquid Glass

Versi ini menyediakan enam preset tema global dan menu **BACKGROUND** pada navigasi dashboard (di ponsel, buka MENU).
Hanya **CS LINE** dan **KAPTEN KASIR** yang dapat melihat menu serta menulis/menghapus
pengaturan melalui API. Staff yang telah login lainnya melihat background yang sama.

## Instalasi
1. Pada proyek Supabase yang sudah berisi data, jalankan hanya
   `migrations/20261222-dashboard-background.sql` bila tabel belum ada. Migrasi aditif,
   idempotent, tidak menghapus data lama. Pada instalasi baru, `deploy-supabase.sql`
   sudah menyertakan tabel tersebut. Jangan jalankan setup ulang jika data sudah ada.
   Jalankan juga `migrations/20261222-seasonal-themes.sql` pada instalasi lama.
   Jalankan juga `migrations/20261222-theme-schedule.sql` untuk mengaktifkan jadwal tema.
   Migrasi ini mempertahankan media dan pengaturan lama.
2. Deploy versi ZIP ini melalui pipeline Cloudflare Pages yang biasa.
   Perintah: `npm ci && npm run build`, output `pages-dist`.
3. Secret dan setting Cloudflare yang lama tetap digunakan:
   DATABASE_URL, DB_SCHEMA, OTP_ENCRYPTION_KEY, SETUP_TOKEN.
   Pertahankan kunci enkripsi OTP yang aktif. Tidak perlu Supabase service_role key
   atau bucket baru. Pastikan DATABASE_URL sudah menunjuk ke Supabase.

## Cara pakai
- Pilih tema Natal, Tahun Baru, Imlek Chinese, Idul Fitri, 17 Agustus, atau Classic Glass.
  Setiap preset memiliki palet warna gelap/terang dan ilustrasi 3D premium asli (satu aset WebP statis) dengan animasi CSS:
  Santa bergerak lembut, salju turun, kembang api mekar, lampion berayun, bulan sabit dan
  ketupat, bendera berkibar, atau kristal kaca. Dekorasi berada di tepi dashboard
  pada desktop dan pada ruang khusus di layar sempit. Preview menunjukkan gerakan
  di ruang tersendiri di atas contoh panel agar tidak tertutup oleh panel.
- Pilih **Background kustom** untuk kembali ke media yang sudah tersimpan. Memilih
  preset lain tidak menghapus file sebelumnya.
- Pilih file JPEG, PNG, GIF, WebP, MP4, atau WebM, maksimal 5 MiB.
- Opacity (0–100%) mengatur intensitas media; kecerahan (25–120%) mengatur terang/redup.
- **Terapkan sekarang** langsung menetapkan tema/pengaturan untuk seluruh staff; jadwal berikutnya tetap tersimpan.
- **Terapkan sesuai jadwal** membuka pilihan tanggal (hari/bulan/tahun) dan jam WIB.
  Jadwal menyimpan preset, opacity dan kecerahan saat dibuat. Maksimal 30 jadwal mendatang;
  waktu yang sama tidak boleh digunakan dua kali. Jadwal yang belum berlaku dapat dibatalkan.
  Background kustom hanya dapat diterapkan sekarang.
- Preview tidak mengubah layar staff. Database menentukan tema efektif menurut waktu server;
  jadwal berlaku saat sinkronisasi berikutnya, termasuk saat dashboard dibuka kembali.
  Tidak memerlukan cron atau polling tambahan.
- Klik **Hapus media & kembali ke Classic** untuk menghapus file aktif dan mengembalikan Liquid Glass.
- Tema aktif, media dan pengaturan tersimpan di satu baris privat PostgreSQL Supabase.
  Background baru mengganti file lama; pengaturan opacity tidak mengunduh ulang media.
- Sinkronisasi otomatis menggunakan polling metadata ringan, sekitar 15 detik pada tab aktif
  (manajer juga memakai kanal sinkronisasi request yang sudah ada), dan saat tab kembali aktif.
  Ini bukan push realtime; koneksi lambat dapat menambah waktu.
- Video mute, loop, diputar dari Blob lokal setelah satu kali unduh per tab, dan dijeda ketika
  tab disembunyikan atau pengguna memilih reduced motion. Codec harus didukung browser.
- Lapisan kontras tetap aktif walaupun intensitas 100%; hanya media diwarnai/diatur,
  bukan teks, tabel, tombol, modal, maupun data. Tema terang dan gelap tetap tersedia.

## Hemat Free Plan
Satu file aktif maksimal 5 MiB, bukan 5 MiB per staff. Gunakan gambar WebP/JPEG di bawah
2 MB atau MP4 pendek/terkompresi. GIF besar tidak direkomendasikan. Browser menggunakan
URL media berdasarkan versi dan cache privat; pengunduhan ulang setiap browser/sesi
masih mungkin. Pemutaran video tidak melakukan streaming database pada setiap loop.
Preset bawaan menggunakan satu atlas WebP kecil dari Cloudflare Pages (bukan Supabase), dengan ilustrasi CSS sebagai fallback. Tidak menyimpan media baru ke database. Animasi dihentikan pada tab
tersembunyi atau bila reduced motion aktif. Perubahan setting hanya mengirim metadata. Metadata poll tidak menyertakan file.
Penghapusan mengganti bytes dengan NULL, PostgreSQL dapat menggunakan kembali ruang
lama melalui VACUUM (ukuran fisik database tidak selalu turun seketika).
Kuota bandwidth dan database tetap terpakai; tidak ada jaminan biaya nol jika kuota
Free Plan terlampaui. Cek Usage Supabase secara berkala.
