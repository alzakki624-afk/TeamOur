# TeamOur

**AXIS 2026 | Frontend Development Competition | GALAKSI 2026**

| Informasi | Keterangan |
| --- | --- |
| Kategori | C - Collaborative Digital Enterprise Platform |
| Identitas peserta | Disimpan terpisah dari repositori |
| Status | Penyimpanan lokal di GitHub Pages atau ruang privat tersinkron di Vercel dengan Neon. |

[Masuk](https://alzakki624-afk.github.io/TeamOur/#/login) · [Daftar](https://alzakki624-afk.github.io/TeamOur/#/daftar) · [Panduan penggunaan](docs/PANDUAN-PENGGUNAAN.md)

![Beranda dengan ilustrasi pekerjaan sebuah tim](public/preview-clear.webp)

## Deploy tim di Vercel

Ikuti [panduan tanpa terminal](docs/VERCEL.md). Impor cabang main, hubungkan PostgreSQL Neon dan tambahkan konfigurasi pengirim Gmail di Vercel. Tabel disiapkan otomatis. Buka /cek-deploy.html pada domain produksi untuk memeriksa koneksi. Daftar untuk membuat ruang privat. Anggota tim bergabung melalui tautan undangan pemilik. Satu email hanya bisa aktif di satu ruang per database.

## Akses dan navigasi di GitHub Pages

Pengguna baru memilih **Daftar**. Pilih jenis ruang kerja sesuai kebutuhan, lalu buat akun. Saat kembali, gunakan **Masuk** dengan email dan kata sandi yang sama di profil peramban ini. Pilih nama pengguna untuk keluar. Gambar di samping formulir memperlihatkan contoh penggunaan fitur. Ruang baru dimulai tanpa proyek atau anggota tambahan.

## Operasional dan evaluasi

Buka **Proyek > Alat kerja** untuk memilih salah satu dari 30 alat. Gunakan **Laporan > Evaluasi proyek** untuk membandingkan bobot hasil, jam kerja, waktu tinjauan dan perubahan jadwal. Lihat [langkah penggunaan dan paket server tim](docs/ALAT-DAN-EVALUASI.md).

## 1. Ringkasan proyek

TeamOur membantu tim mencari penyebab keterlambatan dan memastikan pekerjaan selesai dengan bukti. Misalnya, satu tugas yang belum disetujui dapat menghambat tiga tugas berikutnya. Tim bisa memeriksa ketergantungan, mengatur beban, lalu meninjau hasil sebelum menutup pekerjaan.

## 2. Kategori studi kasus

Kategori C - Collaborative Digital Enterprise Platform. Ruang Umum, Usaha, Organisasi, dan Pendidikan dapat digunakan sesuai konteks tim. Pendaftaran Usaha dan Organisasi tidak memerlukan data kampus.

## 3. Fitur utama

- **Beranda** menampilkan kemajuan, aktivitas, serta pekerjaan yang memerlukan tindakan.
- **Proyek** dan **Tugas saya** menghubungkan pelaksana, tenggat, bukti, serta pemeriksaan hasil.
- **Beban tim**, **Pusat analisis**, dan **Risiko** membantu memilih penanganan. **Aktivitas** dan **Laporan** menyimpan jejak keputusan.
- **Profil saya** mengelola identitas. **Pengaturan** mengatur tampilan, preferensi, dan data akun.
- Pencarian, asisten, dan notifikasi dibuka dari bilah navigasi. Di ponsel, tombol pencarian terpisah dari tiga menu utama.

### Mencari penyebab dan menentukan tindakan

Buka **AI > Smart Knowledge**. Periksa proyek, panduan fitur, atau kondisi sistem. Baca sumber angka dan periksa rekomendasi sebelum bertindak. Analisis lokal tetap tersedia saat mode **Hanya lokal** aktif. Mode ini menghentikan pengiriman ke Dattio. Saat memakai layanan daring, periksa dahulu pesan, lampiran dan konteks yang akan dibagikan. Kunci penyedia berada di server. Jangan menyertakan kata sandi, kunci atau dokumen rahasia.

## 4. Teknologi yang digunakan

React, TypeScript, Vite, CSS Grid dan SVG. GitHub Pages menjalankan aplikasi statis. Akun dan data ruang disimpan di peramban, sedangkan sesi aktif terkait tab. Profil anggota lokal membantu pembagian peran di satu peramban. Untuk masuk dari perangkat berbeda dan membatasi akses melalui server, gunakan [versi tim](server/README.md). Layanan percakapan terpisah dari penyimpanan ruang. Pengujian browser membuat akun melalui formulir dan memakai data sintetis khusus pengujian.

## 5. Alur pengguna

1. Daftar dengan nama, email, dan kata sandi unik minimal 12 karakter. Pilih jenis ruang kerja dan tekan **Buat akun dan masuk**.
2. Siapkan anggota lokal jika bekerja dalam tim, atau buat proyek sendiri. Beri proyek nama dan tenggat yang masuk akal.
3. Buat tugas pertama. Tentukan pelaksana dan tenggat. Untuk mencoba alur peninjauan, tambahkan peninjau lain dan aktifkan kewajiban bukti.
4. Gunakan profil pelaksana untuk memperbarui tugas. Kirim hasil melalui tautan HTTPS beserta keterangannya.
5. Sebagai peninjau, buka **Bukti**. Minta revisi dengan alasan atau setujui hasil sesuai kondisi pekerjaan.
6. Periksa dampaknya di **Beranda**, **Aktivitas**, dan **Laporan**. Gunakan cadangan sebelum menghapus data peramban.
7. Keluar lewat menu akun. Masuk kembali dengan akun yang sama. Perangkat atau profil peramban lain memiliki penyimpanan terpisah.

## 6. Menjalankan karya

Untuk menjalankan aplikasi sekaligus pengujian server, gunakan Node.js 24.18 dan npm 11.16 seperti pada lingkungan pengembangan.

```sh
npm ci
npm run dev
```

Buka alamat yang ditampilkan Vite, biasanya [127.0.0.1:5173](http://127.0.0.1:5173/). Di PowerShell yang membatasi skrip, gunakan `npm.cmd` untuk menggantikan `npm`.

```sh
npm test
npm run test:server
npm run test:e2e
npm run build
npm run preview
```

Untuk memeriksa tata letak dan kontras, biarkan pratinjau aktif. Di terminal kedua jalankan `npm run test:layout` dan `npm run test:contrast`. Untuk memperbarui gambar pratinjau dari data pengujian di pratinjau lokal, gunakan `node scripts/capture-previews.mjs` lalu ulangi build.

### Peta kode

Mulai dari [main.tsx](src/main.tsx) untuk proses awal, [Application.tsx](src/Application.tsx) untuk sesi, dan [Shell.tsx](src/Shell.tsx) untuk navigasi. Tes unit berada di dekat modul yang diuji.

| Area | Lokasi |
| --- | --- |
| Masuk, daftar, akses tim dan pemeriksaan sinkronisasi | [src/access](src/access) |
| Beranda, grafik aktivitas dan prioritas | [src/home](src/home) |
| Pengaturan tampilan, efek kaca dan halaman awal | [src/display](src/display) dan [src/styles](src/styles) |
| Percakapan, berkas, riwayat dan pengetahuan lokal | [src/chat](src/chat) dan [src/knowledge](src/knowledge) |
| Proyek, tugas, bukti dan alat kerja | [src/work](src/work) dan [src/operations](src/operations) |
| Profil, anggota, pengaturan dan bantuan | [src/community](src/community) dan [src/admin](src/admin) |
| Risiko, beban kerja dan laporan | [src/insights](src/insights) |
| Server tim dan penghubung AI untuk situs statis | [server](server) dan [gateway](gateway) |
| Aset, uji peramban dan alat pengemasan | [public](public), [tests](tests) dan [scripts](scripts) |

Saat memperbarui aturan data, periksa juga [model](src/model.ts), [validasi](src/validation.ts) dan [preferensi tampilan](src/appearance.ts). Modul tersebut digunakan oleh peramban dan server. Jalankan `npm test` dan `npm run test:server` setelah perubahan.

Pengujian interaksi memakai Google Chrome lokal dan profil peramban terpisah. Server uji dijalankan otomatis bila port pengembangan belum dipakai. Gunakan alamat HTTP yang tampil saat pratinjau, karena membuka berkas HTML langsung tidak menjalankan modul aplikasi.

## 7. Pengujian fungsional

| Skenario | Hasil yang diharapkan | Hasil lokal |
| --- | --- | --- |
| Ringkasan awal | Data proyek konsisten | Skor 70, 25% terverifikasi, target 25%, 3 risiko terbuka |
| Validasi relasi | Menolak relasi melingkar | Uji aturan dependensi lulus |
| Proses bukti | Tugas terkait baru dibuka setelah hasil diterima | Kirim, revisi, kirim ulang, dan setujui lulus di Chrome desktop dan ponsel simulasi |
| Pemulihan | Opsi disetujui membuat tugas dan menyimpan keputusan | Tugas bertahan setelah halaman dimuat ulang |
| Akses papan ketik | Fokus dapat dilihat dan panel dapat ditutup | Panel tema dan tugas ditutup dengan Escape |
| Responsivitas | Panel samping berubah menjadi panel bawah | Diuji di desktop 1440 x 900 dan ponsel simulasi 390 x 844 |
| Cetak | Panel navigasi tidak masuk laporan | Ringkasan dan lampiran riwayat di A4 |


## 8. Tautan karya

- [Aplikasi di GitHub Pages](https://alzakki624-afk.github.io/TeamOur/)
- [Kode sumber](https://github.com/alzakki624-afk/TeamOur)
- [Persiapan pengumpulan](docs/CHECKLIST-PENGUMPULAN.md)

## 9. Akses untuk juri

Gunakan **Daftar** di profil peramban tersendiri, buat ruang kerja lalu ikuti bagian 5. Tidak ada akun bawaan atau kata sandi bersama. Untuk mencoba pemulihan, buat kode pemulihan sebelum keluar. Penghapusan data situs juga menghapus data akun lokal.

## 10. Tim pengembang

Identitas peserta dan institusi hanya dicantumkan dalam dokumen pendaftaran terpisah.

## 11. Lisensi dan atribusi

Desain lambang dan tata letak dibuat khusus untuk TeamOur. Referensi yang diberikan digunakan sebagai acuan komposisi. Kode karya belum diberi lisensi distribusi oleh tim.

Kanvas Clear dan Tinted memakai satu warna polos. Pantulan mengikuti tepi komponen ketika kursor bergerak. Navigasi dan kontrol tetap berfungsi saat pengguna mengurangi transparansi atau gerakan.

Layanan bersama dapat memakai Web Push untuk kabar baru selama sesi masih aktif. Pengaturan pemasangan dan izin ada di [panduan server](server/README.md). Pustaka [web-push](https://github.com/web-push-libs/web-push) pada server menggunakan lisensi MPL-2.0.

React, React DOM, dan Scheduler memakai lisensi MIT. Ikon berasal dari Lucide. Plus Jakarta Sans dibuat oleh kontributor proyek Plus Jakarta Sans dan memakai SIL Open Font License 1.1. Inter dari The Inter Project Authors juga menggunakan SIL Open Font License 1.1. Untuk Helvetica, Aptos, dan Aptos Display, TeamOur menggunakan huruf yang sudah tersedia di perangkat, dengan Inter sebagai cadangan. Teks lisensi distribusi disertakan di [pemberitahuan pihak ketiga](public/licenses/NOTICE.txt).

Dokumentasi ini mengikuti [templat pengumpulan AXIS](https://github.com/axis-competition/submission-template).
