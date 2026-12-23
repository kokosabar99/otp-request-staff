# Menu IZIN & Kelola Izin

## Update database (wajib, sekali sebelum deploy)

1. Buka Supabase SQL Editor pada **database yang digunakan dashboard saat ini**.
2. Jalankan `migrations/20261223-staff-permissions.sql`, lalu `migrations/20261223-staff-permission-daily-limit.sql`. Terakhir jalankan \`migrations/20261223-staff-permission-history-delete.sql\`. Jika fitur IZIN sudah terpasang, jalankan hanya migrasi yang belum diterapkan.
3. Upload isi folder `otpstaff-main` yang sudah diperbarui ke repository lama, lalu deploy Cloudflare Pages seperti biasa. Build command tetap `npm run build` dan output `pages-dist`.
4. Login kembali atau refresh dashboard.

SQL migrasi membuat empat tabel tambahan pada schema `otp_dashboard`. Tidak melakukan penghapusan data lama dan aman dijalankan kembali. Pengaturan yang telah diubah tidak dikembalikan ke default. File instalasi penuh `deploy-supabase.sql`, `deploy-neon.sql`, dan `schema.sql` juga sudah memuat tabel baru. Jangan menjalankan instalasi penuh hanya untuk fitur IZIN pada database yang sudah aktif.

## Staff (CS LINE, KAPTEN KASIR, CS LC, KASIR)

- Buka menu **IZIN**.
- Tekan tombol pilihan jenis izin, misalnya Merokok, Ambil makan, atau Toilet.
- Tekan **MULAI IZIN**. Kuota diperiksa oleh server dan hanya satu izin aktif dapat dimiliki satu staff.
- Timer menghitung sisa durasi berdasarkan jam server. Refresh atau menutup tab tidak mengulang timer.
- Setelah kembali bekerja, tekan **MASUK / KEMBALI**. Riwayat menampilkan jenis izin, waktu mulai/kembali (WIB), durasi dan status.
- Jika kuota penuh, tombol mulai tidak tersedia sampai slot kosong. Daftar disinkronkan setiap sekitar 10 detik ketika menu terlihat; server tetap memeriksa kuota saat tombol ditekan.
- Jika batas waktu terlewati, status **TERLAMBAT** dan timer menunjukkan waktu lebih. Izin tidak selesai otomatis, agar kuota tidak terbuka ketika staff masih di luar.

## Kapten Kasir dan CS Line

- Buka **KELOLA IZIN**. Staff role lain tidak memiliki akses menu maupun API pengaturan.
- **Atur izin:** maksimal orang bersamaan per role (0–500; 0 menghentikan izin baru), durasi sekali izin (1–240 menit), berlaku untuk izin baru. Default setiap role: 1 orang, 10 menit, dan 4 kali izin per staff per hari, dapat segera diubah. Jatah harian 0 berarti tanpa batas; nilai 1–100 membatasi jumlah izin baru.
- **Tambah jenis** dan **Edit** untuk mengubah nama serta mengaktifkan/nonaktifkan pilihan. Menonaktifkan tidak menghapus riwayat.
- Semua role dapat memantau daftar **Staff sedang izin** di menu **IZIN**: nama, role, jenis izin, durasi berjalan, waktu tersisa/terlambat. Timer bergerak per detik dan daftar disinkronkan sekitar tiap 10 detik. Riwayat pribadi tetap hanya terlihat oleh pemiliknya.
- Di menu IZIN, **Tandai masuk:** gunakan hanya jika staff benar-benar kembali atau untuk mengoreksi izin yang tertinggal; nama pengelola tercatat. Izin staff yang dinonaktifkan juga dapat diselesaikan dengan cara ini.
- Kuota berlaku per role secara global (gabungan shift). Role, jenis dan durasi yang sudah tercatat dipertahankan untuk izin aktif/selesai, termasuk jika pengaturan berubah. Jatah harian dihitung terpisah untuk setiap staff, termasuk izin yang masih aktif. Reset setiap pukul 00:00 WIB berdasarkan waktu mulai izin; izin yang melewati tengah malam dihitung pada tanggal mulai.
- IZIN terpisah dari ABSENSI dan CUTI; tidak mengubah jam clock-in maupun jadwal shift. Tidak ada persyaratan clock-in tambahan untuk memulai izin.

## Kelola Data (Kapten Kasir dan CS Line)

- **Riwayat izin staff**: hapus permanen secara massal untuk izin selesai sebelum tanggal batas WIB, atau pilih riwayat untuk menghapus catatan selesai satu per satu, termasuk hari ini.
- Izin aktif dilindungi. Jatah harian tetap menghitung izin yang dimulai hari ini meskipun riwayatnya sudah dihapus; hanya penghitung agregat per orang/tanggal disimpan untuk menjaga batas harian. Tidak ada perubahan pada kuota atau pengaturan.

## Pengujian lokal

```sh
npm ci
npm run check
node --test tests/staff-permissions.test.js tests/live-ui.test.js
npm run build
```
