# Uji 600 sesi TeamOur sebelum peluncuran

**Apa yang diukur?** Uji ini menjalankan kode layanan TeamOur di komputer pengembang. Tujuannya memastikan pembaruan sesi tetap benar dan hasil penyunting pertama tetap tersimpan saat beberapa orang menyimpan dari versi yang sama. Kapasitas situs sebenarnya baru bisa diukur sesudah instalasi dengan jenis proyek dan paket layanan yang dipakai.

## 1. Menjalankan pengujian lokal

Pemilik yang hanya akan mengimpor proyek ke Vercel dapat langsung mengikuti [panduan penerbitan](VERCEL.md). Pengujian berikut untuk pengembang yang ingin memeriksa ulang hasil saat kode berubah.

Gunakan Node.js 24.4 atau lebih baru dalam lini 24. Buka terminal di folder yang memuat `package.json`. Jalankan `npm ci` pada salinan kerja baru. Setelah dependensi tersedia, kedua pengujian dapat berjalan tanpa koneksi internet.

| Pilihan | Perintah | Tempat penyimpanan selama uji |
| --- | --- | --- |
| PGlite | `node scripts/check-cloud-load.mjs` | PostgreSQL dalam memori, satu koneksi bergantian |
| PostgreSQL 18 di Windows | `node scripts/check-cloud-load.mjs --postgres` | Klaster terpisah sementara, maksimal enam koneksi dari satu proses aplikasi |

Pilihan kedua memerlukan `initdb.exe` dan `pg_ctl.exe` di `C:/Program Files/PostgreSQL/18/bin`. Pengujian membuat klaster baru di direktori sementara Windows, memilih port dinamis dan mendengarkan hanya di `127.0.0.1`. Nama pengguna dan sandi dibuat acak. Pengujian menghentikan klaster sementara dan membersihkan direktorinya setelah selesai. Biarkan terminal tetap terbuka sampai perintah kembali. Jangan gunakan direktori data PostgreSQL milik aplikasi lain.

Kedua pilihan menggunakan data rekaan. Skrip mengirim objek permintaan langsung ke fungsi yang sama dengan versi Vercel. Skrip tidak memakai alamat Neon, kredensial produksi, email, layanan notifikasi, atau AI. Tidak ada opsi untuk menunjuk situs dari internet.

## 2. Membaca hasil

Pada pengujian standar ada 30 ruang terpisah. Setiap ruang berisi 20 akun, satu proyek dan 24 tugas. Terdapat 600 sesi yang berbeda. Akun dan sesi disiapkan langsung oleh pembuat data uji. Waktu yang dibutuhkan untuk membuka halaman, memproses sandi atau mendaftar tidak ikut dihitung.

| Tahap | Permintaan terukur | Hasil yang harus terlihat |
| --- | ---: | --- |
| Tanpa perubahan | 3.180 | Tiga gelombang untuk setiap tingkat 10, 50, 100, 300 dan 600 sesi. Semua mendapat 200 dan hanya penanda bahwa datanya sama. |
| Baca awal | 120 | Empat penyunting per ruang mendapat salinan yang tepat untuk akunnya. |
| Simpan versi sama | 120 | Dalam setiap ruang, empat akun menyunting biodatanya masing-masing. Satu perubahan tersimpan, tiga lainnya ditolak dengan 409 karena versi sudah berubah. Total 30 respons 200 dan 90 respons 409. |
| Perubahan baru | 600 | Semua sesi menerima hasil yang sesuai dengan ruang masing-masing. Hanya biodata penyunting yang berhasil yang berubah. |
| Simpan ulang sesudah muat | 30 | Satu penyunting yang mengalami konflik di setiap ruang memuat versi terbaru lalu mengajukan ulang perubahannya. Kedua biodata tersimpan dengan benar. |
| **Total** | **4.050** | **3.960 respons 200 dan 90 respons 409 yang disengaja.** |

Satu permintaan pemanasan tidak dihitung. Pada tiap gelombang, semua permintaan diajukan bersama. Satu gelombang selesai sebelum gelombang berikutnya dimulai. Koneksi ke PostgreSQL melayani antrean secara bertahap. Ada perbedaan antara banyaknya sesi aktif, jumlah permintaan yang bersamaan dan jumlah koneksi database.

- **p50_ms** menunjukkan batas waktu yang dicapai setidaknya separuh permintaan pada tahap itu.
- **p95_ms** menunjukkan batas waktu yang dicapai setidaknya 95 persen permintaan. Jika nilainya 800, sedikitnya 95 dari 100 permintaan selesai dalam waktu paling lama 0,8 detik.
- **maks_ms** adalah waktu terlama. Pengukuran dimulai bersama untuk seluruh gelombang dan berakhir setelah isi balasan dibaca. Waktu dalam antrean ikut dihitung.
- **status** mengelompokkan balasan HTTP. Kode 409 memang diharapkan dalam uji benturan penyuntingan. Respons 409 pada tahap lain, kehilangan data, ruang tertukar, atau respons gagal akan menghentikan pengujian.

Untuk membandingkan revisi, jalankan pilihan yang sama sedikitnya tiga kali saat komputer tidak sibuk. Catat versi kode, pilihan database, waktu, p95 dan status per tahap. Gunakan nilai tengah dari beberapa pengukuran. Hindari membandingkan dua jenis database sebagai bukti peningkatan yang disebabkan oleh kode.

### Pilihan satu ruang besar

Jalankan `npm run test:load -- --postgres --one-room` atau `npm run test:load -- --one-room`. Satu ruang berisi 600 akun, satu proyek dan 24 tugas. Gelombang tanpa perubahan tetap berjumlah 3.180. Empat penyunting membaca dan mengirim revisi bersamaan. Satu berhasil, tiga mendapat 409. Seluruh 600 sesi membaca data baru, lalu satu penyunting mencoba lagi. Dari 3.789 permintaan, harus ada 3.786 respons 200 dan tiga respons 409. Pemeriksaan berlaku bagi tiap akun. Permintaan yang masih menunggu pembacaan versi baris yang sama di instans yang sama dapat berbagi satu kueri tanpa menyimpan hasil sebagai cache setelah kueri selesai.

## 3. Pemeriksaan setelah pemasangan

1. Pakai lingkungan uji yang terpisah dari data utama. Gunakan contoh yang mirip dengan tim sungguhan, termasuk proyek lama, komentar dan bukti kerja. Pastikan notifikasi dan email uji tidak sampai kepada orang lain.
2. Mulai dengan tim kecil yang bersedia berpartisipasi. Catat berapa yang aktif, berapa yang sedang membuka proyek dan berapa yang menyimpan bersama. Minta mereka memeriksa apakah perubahan terlihat dari perangkat kedua.
3. Lihat waktu respons dan jumlah kegagalan di Vercel serta tingkat pemakaian dan koneksi di Neon. Catat kapan layanan pertama kali diakses setelah tidak aktif. Bandingkan dengan saat sudah aktif.
4. Perluas partisipasi bertahap sesuai anggaran dan kapasitas terukur. Periksa juga beberapa orang yang bekerja dalam satu ruang besar. Bandingkan waktu respons pada satu ruang besar dengan banyak ruang kecil.
5. Hentikan penambahan pengguna jika kondisi mulai memburuk. Contohnya, berulang kali muncul 429 atau 503, penyimpanan lambat hingga dibatalkan browser, atau perubahan sebelumnya tidak lagi terlihat. Catat waktu, jenis aktivitas, ukuran ruang dan status. Simpan salinan data yang belum tersinkron sebelum memuat ulang.
6. Jika suatu ruang menampilkan data yang salah atau perubahan hilang, hentikan uji dan minta pengelola meninjau hak akses serta versi simpanan terlebih dahulu. Jangan menyertakan kuki, isi pesan, sandi, tautan undangan atau kunci di laporan.

Uji lokal tidak mencakup jaringan perangkat, waktu memulai fungsi Vercel, jeda saat Neon aktif kembali, banyak instans, gangguan penyedia, biaya, operasi AI atau beban berkelanjutan selama berjam-jam. Gunakan hasil lokal sebagai pemeriksaan regresi. Kapasitas produksi tetap perlu dibuktikan melalui pengamatan penggunaan nyata.
