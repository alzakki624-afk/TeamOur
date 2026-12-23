# TeamOur privat

Paket ini menjalankan satu ruang kerja untuk tim kecil. Gunakan Node.js 24.4 atau lebih baru pada lini 24 dan npm. Halaman web sudah dibangun di `dist`. Modul server dan kode aplikasi yang diperlukan Node ada di `server` dan `src`. Akun dan data yang dibuat di peramban pada situs publik tetap terpisah.

## Ingin memakai Vercel?

Buka [panduan Vercel dan Neon](https://github.com/alzakki624-afk/TeamOur/blob/main/docs/VERCEL.md). Impor cabang main dari GitHub. Langkah instalasi di bawah hanya untuk komputer yang menjalankan server sendiri. Simpan ZIP ini sebagai cadangan. Untuk email di server mandiri, isi GMAIL_USER dan GMAIL_APP_PASSWORD di .env.local dengan alamat pengirim dan sandi aplikasi khusus dari Google.

## Instalasi pertama

1. Ekstrak ke folder privat baru. Jalankan perintah berikut dari folder yang memuat `package.json`. Instalasi pertama memerlukan akses ke registri npm atau cache dependensi. Periksa sumber arsip sebelum menjalankan kode.

   ```sh
   node --version
   npm ci --ignore-scripts --no-audit --no-fund
   npm test
   ```

   Tes memeriksa daftar SHA-256, menyalakan layanan pada port lokal sementara, memeriksa halaman dan aset awal serta API kesehatan, lalu menutup layanan uji. Tes memakai folder kosong terpisah. Daftar hash internal berguna untuk mendeteksi perubahan file. Bandingkan juga hash ZIP dengan catatan pembuat paket dari saluran tepercaya.

2. Salin `env.example` menjadi `.env.local` di sebelah `package.json`. Gunakan `Copy-Item env.example .env.local` di PowerShell atau `cp env.example .env.local` di Linux. Jangan menimpa konfigurasi lama. Atur `TEAMOUR_DATA` ke direktori privat, persisten, di luar aplikasi dan di luar folder sinkronisasi. Contoh Windows `D:/TeamOurData/tim1`. Bawaan `~/.teamour/shared` memakai akun sistem yang menjalankan layanan. Pakai folder baru jika sudah memiliki server lain.
3. Batasi akses folder data dan konfigurasi hanya untuk akun sistem pengelola. Gunakan satu proses per folder data. Jalankan `npm start` dari terminal privat. Tautan penyiapan pemilik muncul di terminal satu kali per proses selama ruang belum dibuat. Jangan publikasikan log, potret layar atau tautan tersebut. Masa berlaku satu jam. Jalankan ulang bila kedaluwarsa.
4. Buka tautan penyiapan, buat pemilik dan pilih jenis ruang. Pilih kata sandi unik sepanjang 12 hingga 256 karakter. Setelah itu masuk lewat `http://127.0.0.1:4280` dengan email dan kata sandi. Untuk memeriksa layanan, buka `http://127.0.0.1:4280/api/health` dan periksa respons `{"ok":true}`.
5. Dari **Ruang kerja**, tambahkan calon anggota, pilih peran dan buat tautan di **Undangan akun**. Bagikan secara privat. Tautan cocok dengan satu email, berlaku 24 jam dan hanya sekali pakai. Penerima membuka tautan di perangkat atau profil peramban terpisah. Tambahkan anggota ke proyek agar memiliki akses. Uji dengan membuat tugas, mengirim bukti dan meminta peninjau memeriksanya.

## Akses dari perangkat lain

Alamat bawaan hanya dapat dibuka di komputer server. Siapkan DNS privat, pembatasan jaringan dan sertifikat TLS tepercaya. Atur `TEAMOUR_HOST` ke IP antarmuka privat, `TEAMOUR_PORT` ke port yang dipilih, `TEAMOUR_ORIGIN` ke alamat HTTPS yang dibuka pengguna tanpa garis miring akhir, misalnya `https://tim.contoh.id:4280`. Arahkan `TEAMOUR_CERT` dan `TEAMOUR_KEY` ke berkas PEM di luar aplikasi. Mulai ulang dan uji lagi API kesehatan dengan alamat baru. Situs publik menyediakan pintasan manual melalui **Pengaturan > Data > Buka server tim**.

## Email, operator dan layanan tambahan

- Tanpa pengirim email, bagikan tautan undangan secara pribadi. Konfirmasi email dan pemulihan kata sandi memerlukan pengirim. Arahkan `TEAMOUR_MAILER` ke modul ESM tepercaya di luar aplikasi yang mengekspor `async function sendMail({to,purpose,url,expiresAt,signal})`. Tujuan pesan meliputi `invite`, `verify`, `change` dan `recover`. Kirim URL lengkap termasuk fragmen, gunakan waktu kedaluwarsa dalam milidetik sejak epoch, hormati AbortSignal, lempar galat jika pengiriman gagal dan jangan catat tautan atau kredensial. Batas pengiriman 10 detik.
- Setelah modul aktif, pemilik akun yang ditunjuk perlu memverifikasi email di **Profil saya**. Hentikan server. Cocokkan akun yang dipilih secara privat di bagian `accounts` pada `workspace.json`, periksa `verifiedAt`, lalu salin hanya nilai `serviceId` ke `TEAMOUR_OPERATOR_ID`. Mulai ulang. Panel operator tersedia di **Pengaturan > Data**. Operator bisa menjawab laporan dan membatasi akun anggota. Akses ke proyek tetap mengikuti peran proyek. Kosongkan variabel dan mulai ulang untuk mencabut penugasan.
- Smart Knowledge lokal tersedia tanpa layanan eksternal. Percakapan daring memerlukan kunci baru pada `DATTIO_API_KEY` di proses server. Kuota bawaan 60 permintaan per akun dan 600 per server per hari UTC. Web Push opsional memerlukan pasangan VAPID `TEAMOUR_PUSH_PUBLIC`, `TEAMOUR_PUSH_PRIVATE`, serta alamat kontak HTTPS atau mailto `TEAMOUR_PUSH_CONTACT`. Jangan masukkan rahasia ke dalam `dist` atau mengemas ulang data server.

## Cadangan, pemulihan dan kembali ke versi lama

`workspace.json` berisi data kerja, lampiran dan akun. Data kerja tersimpan tanpa enkripsi berkas bawaan. Lindungi media penyimpanan. Simpan sertifikat dan konfigurasi secara terpisah. Sesi berlangsung hingga delapan jam dan berakhir saat layanan dihentikan. Batas simpan ruang adalah 6 MB per permintaan. Uji dengan beban tim sendiri sebelum penggunaan luas.

1. `TEAMOUR_DAILY_BACKUP=1` menyalin data jika tersedia saat mulai dan setiap 24 jam ke tujuh slot hari UTC di folder `snapshots`. Mulai ulang pada hari yang sama dapat mengganti slot hari itu. Untuk cadangan manual, hentikan layanan dengan Ctrl+C, jalankan `npm run data -- save` dan salin berkas yang ditampilkan ke media privat lain. Pastikan ruang sudah dibuat.
2. Sebelum pembaruan, simpan juga paket versi lama, berkas data asli dan pengaturan terpisah. Periksa cadangan layanan dengan `npm run data -- check ../cadangan/day-2.json`. Sesuaikan jalurnya. Ekspor dari peramban tidak memuat akun server.
3. Pulihkan ke folder baru di luar aplikasi dengan `npm run data -- restore ../cadangan/day-2.json ../uji-pulih`. Gunakan lokasi induk yang sudah ada. Sumber dipertahankan. Pemulihan menetapkan revisi baru dan menambahkan ID layanan bagi akun lama bila perlu. Undangan lama harus dibuat ulang.
4. Di instalasi uji terpisah, arahkan `TEAMOUR_DATA` ke folder pemulihan, gunakan port berbeda di 127.0.0.1, nonaktifkan layanan tambahan dan periksa akun, akses proyek, bukti dan aktivitas. Bila benar, hentikan proses uji lalu alihkan instalasi utama ke folder hasil pemulihan. Periksa kembali ID operator.
5. Jika pembaruan gagal, hentikan versi baru dan pertahankan datanya untuk rekonsiliasi. Ekstrak kembali paket sebelumnya, jalankan instalasi dan tes, lalu gunakan salinan data dan konfigurasi sebelum pembaruan. Uji kesehatan serta login sebelum membuka akses anggota. Perubahan sejak cadangan perlu dipulihkan terpisah.

Lisensi antarmuka tersedia di `dist/licenses/NOTICE.txt`. Daftar sumber dan lisensi dependensi server ada di `SERVER-LICENSES.txt` dan paket npm masing-masing.
