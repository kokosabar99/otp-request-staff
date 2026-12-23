# Musik tema OTP Request

Tombol not musik tersedia di header untuk semua role. Klik untuk menghidupkan atau mematikan musik bagi akun Anda saja. Hijau berarti musik sedang diputar atau mulai diputar.

- Natal: aransemen instrumental baru Jingle Bells (melodi tradisional 1857 oleh James Lord Pierpont), lonceng Natal, piano, trompet, dan perkusi.
- Tahun Baru: aransemen perayaan Auld Lang Syne (melodi tradisional), brass, irama pesta, dan efek kembang api lembut.
- Imlek: aransemen original meriah bernuansa pentatonik dengan koto, suling dan drum.
- Idul Fitri: aransemen original meriah dengan petikan, suling dan perkusi tangan.
- 17 Agustus: aransemen mars original bernuansa kemerdekaan, brass dan drum.
- Classic Glass dan background kustom: instrumental jazz ringan dan elegan.

Semua soundtrack tanpa vokal, berulang otomatis, dan mengikuti tema aktif global termasuk perubahan jadwal. Preferensi lokal setiap akun tidak mengubah musik staff lain. Secara default musik mati.

Musik langsung berhenti ketika pindah tab browser, pindah jendela atau meminimalkan browser. Saat kembali ke tab OTP Request, musik dilanjutkan apabila preferensinya aktif. Tidak ada pemutaran atau pengunduhan lagu baru di tab yang tersembunyi. Jika browser memblokir autoplay setelah kembali, ketuk ikon musik. Musik berhenti saat keluar akun; halaman login/daftar tetap senyap.

MP3 statis disajikan oleh Cloudflare Pages, bukan disimpan di Supabase. Tidak ada query baru. Generator Python menggunakan FluidSynth dan TimGM6mb GM soundfont (Tim Brechbill/David Bolton, GPL-2; soundfont tidak dibundel). Untuk membuat soundtrack ulang, gunakan scripts/generate-theme-music.py dengan FluidSynth, NumPy, ffmpeg, dan GM soundfont lokal. Aransemen serta melodi nontradisional dibuat untuk proyek ini.
