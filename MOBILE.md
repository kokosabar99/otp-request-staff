# OTP Request — tampilan mobile dan persiapan aplikasi

Dashboard memiliki tata letak HP, tablet, dan desktop. Pada layar hingga 760 px tersedia navigasi bawah, tombol sentuh besar, input minimum 16 px, popup yang menyesuaikan tinggi keyboard, dan safe area untuk notch/Home indicator. Tabel panjang tetap dapat digeser dalam frame tanpa menggeser seluruh halaman. Hak akses tetap mengikuti role server.

## PWA

`public/manifest.webmanifest`, `public/pwa.js`, `public/sw.js`, dan ikon PNG menyiapkan pemasangan sebagai aplikasi web. Android: menu browser → Install/Tambahkan ke layar utama. iPhone/iPad: Safari → Bagikan → Tambahkan ke Layar Utama. Menu aplikasi juga menyediakan petunjuk pemasangan. Tampilan terpasang memakai mode standalone sesuai dukungan browser.

Service worker hanya menyediakan halaman offline umum dan ikon. Halaman akun, API, OTP, secret 2FA, dan file QR tidak disimpan di cache service worker. Login, Clock In, approval, dan OTP produksi tetap memerlukan koneksi internet.

Panduan resmi pemasangan: https://web.dev/learn/pwa/installation
Safe area WebKit: https://webkit.org/blog/7929/designing-websites-for-iphone-x/

## Pembungkusan native berikutnya

Paket ini belum berisi APK/AAB Android atau IPA iOS dan belum menyertakan proyek native. Untuk tahap berikutnya:

- Gunakan origin HTTPS produksi yang sama dengan backend Cloudflare. DATABASE_URL Supabase dan OTP_ENCRYPTION_KEY tetap berada di server.
- Android WebView memerlukan izin INTERNET serta CAMERA dan penanganan permintaan kamera/file chooser pada layer native.
- iOS WKWebView memerlukan deskripsi penggunaan kamera melalui NSCameraUsageDescription dan pengelolaan izin yang sesuai.
- Wrapper perlu menangani unduhan blob/data URL, termasuk PNG/SVG/HTML ekspor QR, clipboard, dan tombol Back untuk menutup popup/navigasi.
- Notifikasi desktop yang sudah ada berjalan selama dashboard terbuka. Push native Android/iOS saat aplikasi ditutup memerlukan integrasi push tersendiri.
- Signing Android dan signing/provisioning iOS dikerjakan pada tahap build native, menggunakan akun serta sertifikat pemilik aplikasi.

## Verifikasi

54 pengujian otomatis lulus, termasuk hak akses navigasi mobile, ukuran ikon, manifest, dan batas cache service worker. CSS mobile serta bundling Worker lolos pemeriksaan. Pengujian perangkat fisik Android/iOS, kamera native, keyboard native, dan build toko aplikasi belum dilakukan.
