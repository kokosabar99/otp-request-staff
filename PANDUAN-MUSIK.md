# Musik tema OTP Request

Tombol not musik di header tersedia untuk semua role. Klik untuk hidup/matikan musik. Pada HP, ikon muncul di deretan kontrol atas. Status berwarna hijau berarti musik sedang diputar atau mulai diputar.

- Tema Natal: lonceng dan sleigh bells.
- Tahun Baru: melodi perayaan dengan efek kembang api lembut.
- Imlek: petikan bernuansa pentatonik, suling, gong.
- Idul Fitri: petikan oud, suling, perkusi ringan.
- 17 Agustus: instrumental mars bernuansa kemerdekaan.
- Classic Glass dan background kustom: instrumental ambient.

Semua aransemen asli, tanpa vokal. Musik berulang otomatis, mengikuti tema aktif global termasuk perubahan jadwal. Preferensi disimpan lokal untuk setiap akun, sehingga tidak mengubah musik staff lain. Secara default musik mati. Jika browser membatasi autoplay setelah membuka ulang dashboard, ketuk ikon musik untuk memulai kembali. Musik berhenti saat keluar akun; halaman login/daftar tetap senyap.

Audio disajikan sebagai MP3 statis oleh Cloudflare Pages, hanya diambil ketika diputar, tanpa penyimpanan atau query tambahan Supabase. Script pembuat aransemen ada di scripts/generate-theme-music.py.
