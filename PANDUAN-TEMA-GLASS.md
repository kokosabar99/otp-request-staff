# Liquid Glass — tema dashboard OTP Staff

Default bagi pengguna baru: Liquid Glass terang dengan cahaya cyan-lembut, perak, dan lavender, permukaan kaca transparan berkilau serta teks navy pekat. Mode gelap menggunakan navy kaca dan cahaya biru-violet.
Tombol matahari/bulan pada header tetap mengubahnya ke glass terang/gelap. Pilihan tema yang sebelumnya disimpan tetap dihormati.

## Keterbacaan
- Teks tidak diberi efek opacity atau blur.
- Input, dropdown, tabel, badge status, tombol dan dialog memakai warna kontras yang solid.
- OTP dan angka tetap mudah dibaca, termasuk saat menunggu atau mendekati kedaluwarsa.
- Tombol nonaktif tetap terbaca tetapi dibedakan dari tombol aktif.
- Glass memakai gradien cair, tepi kaca reflektif, dan bayangan berlapis. Blur hanya pada header, judul, ringkasan dan layar login; kartu OTP tetap ringan. Tombol dan input utama mempertahankan warna solid.
- Layout desktop dan mobile lama dipertahankan; grid OTP memberi ruang tambahan untuk label dan tombol.
- Efek transparan memiliki fallback untuk preferensi reduced transparency dan browser tanpa backdrop-filter.

## Deploy
Gunakan konfigurasi Cloudflare Pages yang sama dengan versi Supabase Data Manager, build command `npm run build`, output `pages-dist`.
Tidak diperlukan migrasi database atau perubahan environment variable untuk tema ini. Semua fungsi pada versi sebelumnya dipertahankan; lihat PANDUAN-KELOLA-DATA.md.

## Pengujian
Pengujian otomatis mencakup sintaks CSS, urutan stylesheet, pasangan kontras utama pada dua tema serta komposisi kaca dengan warna latar.
Pengujian visual browser lokal tidak dapat dilakukan pada lingkungan pengerjaan karena executable Chromium tidak tersedia.
