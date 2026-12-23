# TeamOur

**AXIS 2026 | Frontend Development Competition | GALAKSI 2026**

| Informasi | Keterangan |
| --- | --- |
| Kategori | C - Collaborative Digital Enterprise Platform |
| Identitas peserta | Disimpan terpisah dari repositori |
| Status | Demo publik dengan penyimpanan peramban. Mode tim memerlukan server terpisah. |

[Buka TeamOur](https://alzakki624-afk.github.io/TeamOur/) · [Coba latihan interaktif](https://alzakki624-afk.github.io/TeamOur/#/panduan) · [Panduan penggunaan](docs/PANDUAN-PENGGUNAAN.md)

![Beranda Project Aurora dalam mode Clear](public/demo-clear.webp)

## Akses dan navigasi

Pilih **Buka demo** untuk menilai Project Aurora tanpa mendaftar. Untuk membuat ruang sendiri di perangkat ini, pilih **Daftar** lalu gunakan alamat email dan kata sandi yang didaftarkan saat masuk kembali. Gunakan menu akun untuk keluar. Di **Profil saya**, pilih **Keamanan akun** dan buat kode pemulihan sekali pakai sebelum Anda membutuhkannya.

Bilah kaca membentang dari kiri ke kanan dan merapat saat halaman digulir. Di desktop, kapsul Dynamic Island menempatkan pencarian, asisten dan notifikasi di tengah bilah. Gunakan Ctrl+K untuk membuka pencarian. Pada ponsel, tiga pintasan berada dalam satu kapsul dan tombol Cari berdiri sendiri. Buka **Lainnya** di pojok kanan atas untuk mengakses menu lain. Ketuk lonceng untuk membuka notifikasi tanpa meninggalkan halaman. Bilah gulir disembunyikan tanpa menghalangi gulir sentuh, roda tetikus, dan papan ketik.

**Fokus** menampilkan progres, aktivitas dan pekerjaan proyek terpilih. Gunakan **Semua proyek** untuk memperluas antrean, atau **Lengkap** untuk membuka semua panel. Semua peran dapat membuka **Profil saya** untuk menyunting nama, foto, deskripsi diri dan keterampilan. Di **Tampilan adaptif**, sesuaikan tema, jenis dan ukuran huruf, jarak, transparansi, gerakan serta posisi menu samping. Tampilan demo disimpan per akun dan ruang di peramban ini. Pada layanan bersama, aktifkan **Sinkronkan tampilan antarperangkat** agar pilihan pribadi ikut dimuat saat Anda masuk di perangkat lain. Pilih contoh kegiatan Usaha, Organisasi atau Pendidikan lewat latihan interaktif pada Panduan demo.

Lihat [catatan revisi, pengujian dan penggunaan Dattio](docs/PERUBAHAN.md). Buka **AI** di bilah atas. Ketik pesan, tempel tangkapan layar atau lampirkan dokumen dengan ikon penjepit kertas. Anda bisa langsung bertanya di demo. Tulis “Buka laporan” untuk mencoba persetujuan tindakan tanpa memakai kuota. Pilih Proyek untuk melihat prioritas dan Riwayat untuk melanjutkan obrolan. Dattio menerima hitungan proyek hanya atas pilihan pengguna.

## 1. Ringkasan proyek

Keterlambatan satu tugas dapat menahan beberapa anggota sekaligus. Dalam Project Aurora, pekerjaan integrasi belum dapat dimulai karena format respons autentikasi belum disepakati. Ketua tim perlu tahu siapa yang terdampak, kapasitas siapa yang tersedia, serta hasil apa yang siap ditinjau.

TeamOur menghubungkan penugasan, bukti hasil kerja, dan keputusan pemulihan. Pilih ruang Usaha, Organisasi, Pendidikan, atau Umum. Jenis ruang menyesuaikan contoh proyek. Anggota bekerja sesuai peran dan keanggotaan proyek, tanpa syarat institusi atau nomor mahasiswa.

## 2. Kategori studi kasus

TeamOur masuk kategori C. Setiap proyek memiliki pengelola, anggota, tahap, dan tenggat. Papan tugas menjelaskan tanggung jawab tiap anggota. Laporan merangkum kemajuan serta keputusan tim.

## 3. Fitur utama

| Fitur | Pengguna | Kegunaan |
| --- | --- | --- |
| Ruang kerja dan anggota | Pemilik | Membuat ruang kerja, menambah akun simulasi, mengelola kapasitas dan peran |
| Proyek dan papan | Pemilik, Pengelola proyek | Menentukan lingkup, jadwal, prioritas, penanggung jawab, dan dependensi |
| Tugas saya | Semua peran | Mencatat progres, mengirim tautan atau lampiran, melaporkan hambatan |
| Pusat bukti | Pengelola dan anggota | Membandingkan versi, membahas kiriman, mendelegasikan tinjauan, meminta revisi dan mengoreksi keputusan sesuai izin |
| Pusat analisis dan risiko | Semua peran | Melihat beban dan dampak hambatan. Keputusan pemulihan hanya oleh pengelola |
| Aktivitas dan notifikasi | Semua peran | Menelusuri perubahan sesuai proyek dan membuka objek terkait |
| Laporan | Semua peran | Membandingkan periode, meninjau versi rencana, mengunduh CSV dan mencetak A4 |
| Rencana harian | Pelaksana | Menyusun pekerjaan dengan waktu yang tersedia dan menandai hambatan |
| Ketersediaan dan serah terima | Anggota dan pengelola | Meminta perubahan jam, memeriksa cuti, mengalihkan koordinasi proyek dan mengatur izin per proyek |
| Penyerahan | Pengelola | Membandingkan tanggal penyerahan dengan rencana awal dan menyiapkan paket klien |
| Pencarian | Semua peran | Menemukan anggota, risiko, dan tugas. Gunakan Ctrl+K atau Cmd+K |

### Mencari penyebab dan menentukan tindakan

Buka **AI > Smart Knowledge** di bilah atas. Pilih satu proyek atau seluruh proyek yang terlihat. Tim dapat memeriksa pekerjaan yang menghambat tugas lain, tenggat, ketidaksesuaian bukti dan kapasitas tujuh hari. Buka temuan, baca alasannya, lalu tinjau tujuan sebelum memberi izin. Coba ketik **Cek beban tim** atau **Apa status tugas Backend API?** di akun demo pengelola proyek.

Bagian **Panduan** membantu mencari langkah kerja. Bagian **Sistem** memeriksa kondisi akses akun dan ruang. Pemeriksaan memakai data yang tersedia di perangkat. Untuk meminta bantuan model dengan angka ringkasan, pilih **Susun rencana**, tinjau draf, lalu kirim jika setuju.

## 4. Teknologi yang digunakan

- React, TypeScript, Vite, CSS Grid, Flexbox, dan SVG. Font, ikon, dan ilustrasi disajikan dari aplikasi.
- Data contoh disusun dalam `src/seed.ts`. Setiap browser menyimpan salinan sendiri di localStorage. Sesi aktif disimpan di sessionStorage. Tab dari alamat yang sama menerima perubahan melalui peristiwa storage.
- `src/store.ts` memeriksa izin, menggabungkan perubahan dengan riwayat, dan menghitung ulang pemicu risiko. `src/work` menangani tugas dan bukti. `src/community` menangani anggota, notifikasi, dan pengaturan. `src/insights` menangani analisis dan pelaporan.
- Rekomendasi berasal dari aturan dan kondisi proyek lokal. Tidak ada layanan eksternal, token, atau pengaturan lingkungan yang dibutuhkan.
- Demo statis memakai identitas simulasi. Undangan berlaku di browser yang sama tanpa pengiriman email. Gunakan nama, email, dan tautan contoh saja. Mode tim opsional memakai server Node terpisah. Baca [panduan mode tim](server/README.md) sebelum mencobanya.
- GitHub Pages menyajikan hasil build statis dari cabang `gh-pages`. Cabang `main` berisi kode sumber. Rute memakai fragmen URL agar tautan tetap dapat dibuka setelah penyegaran halaman.

## 5. Alur pengguna

1. Pilih **Buka demo**, pilih **Pengelola proyek** lalu **Masuk**. Pilih **Ringkasan** untuk memeriksa angka Project Aurora.
2. Pilih **Pusat analisis** untuk melihat empat tugas yang menunggu Backend API. Periksa kapasitas Budi di **Beban tim**.
3. Buka **Proyek**, pilih Project Aurora, lalu buka **Papan**. Buat tugas untuk Citra dengan Andi sebagai peninjau. Biarkan Wajib bukti aktif.
4. Tekan profil, pilih **Citra**, lalu buka **Tugas saya**. Ubah progres dan kirim tautan HTTPS beserta deskripsi hasil.
5. Kembali sebagai **Andi**. Di **Bukti**, minta revisi dengan alasan atau setujui pekerjaan. Progres terverifikasi berubah setelah persetujuan.
6. Buka **Risiko** dan pilih hambatan integrasi. Minta saran pemulihan, periksa salah satu opsi, lalu setujui. Tugas tindak lanjut muncul di papan.
7. Periksa **Aktivitas** dan **Laporan**. Pilih periode untuk riwayat, lalu gunakan **Cetak PDF** lalu **Lanjutkan ke cetak**.
8. Untuk mengulang demo, masuk sebagai Eka di Aurora Digital Lab. Buka **Pengaturan** dan pilih **Atur ulang data demo**. Konfirmasi hanya mengganti data di ruang contoh tersebut. Ruang lain tetap tersimpan.

Panduan lebih lengkap tersedia di [Panduan penggunaan](docs/PANDUAN-PENGGUNAAN.md).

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

Untuk memeriksa tata letak dan kontras, biarkan pratinjau aktif. Di terminal kedua jalankan `npm run test:layout` dan `npm run test:contrast`. Untuk memperbarui tangkapan layar demo dari data contoh di pratinjau lokal, gunakan `node scripts/capture-demo.mjs` lalu ulangi build.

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

Lihat [revisi audit kritis K001 sampai K198](docs/REVISI-KRITIS.md), [perubahan untuk 198 temuan dan 22 usulan fitur](docs/REVISI-AUDIT.md) serta [catatan audit awal](docs/STATUS-REVISI.md). Pengujian dilakukan lewat browser, tanpa perangkat fisik atau uji pengguna lapangan.

## 8. Tautan karya

| Berkas | Status |
| --- | --- |
| Aplikasi | [TeamOur di GitHub Pages](https://alzakki624-afk.github.io/TeamOur/) |
| Repositori | [Kode sumber TeamOur](https://github.com/alzakki624-afk/TeamOur) |
| Video demo | Rekaman lokal 2 menit 39,6 detik |
| Dokumen ringkasan | Dokumen empat halaman disimpan terpisah dari repositori |

Lihat [daftar persiapan pengumpulan](docs/CHECKLIST-PENGUMPULAN.md).

## 9. Akun demonstrasi untuk juri

Pilih **Buka demo**, pilih peran dan tekan **Masuk**. **Pemilik** membuka akun Eka, **Pengelola proyek** membuka akun Andi, dan **Anggota** membuka akun Citra. Budi serta Deni tersedia melalui **Lihat semua akun** atau profil. Semua akun ini fiktif.

## 10. Tim pengembang

Identitas peserta dan institusi hanya dicantumkan dalam dokumen pendaftaran terpisah.

## 11. Lisensi dan atribusi

Desain lambang dan tata letak dibuat khusus untuk TeamOur. Referensi yang diberikan digunakan sebagai acuan komposisi. Kode karya belum diberi lisensi distribusi oleh tim.

Kanvas Clear dan Tinted memakai satu warna polos. Pantulan mengikuti tepi komponen ketika kursor bergerak. Navigasi dan kontrol tetap berfungsi saat pengguna mengurangi transparansi atau gerakan. Gambar Aurora lama dipertahankan sebagai aset sumber dan tidak dipasang sebagai latar halaman.

Layanan bersama dapat memakai Web Push untuk kabar baru selama sesi masih aktif. Pengaturan pemasangan dan izin ada di [panduan server](server/README.md). Pustaka [web-push](https://github.com/web-push-libs/web-push) pada server menggunakan lisensi MPL-2.0.

React, React DOM, dan Scheduler memakai lisensi MIT. Ikon berasal dari Lucide. Plus Jakarta Sans dibuat oleh kontributor proyek Plus Jakarta Sans dan memakai SIL Open Font License 1.1. Inter dari The Inter Project Authors juga menggunakan SIL Open Font License 1.1. Untuk Helvetica, Aptos, dan Aptos Display, TeamOur menggunakan huruf yang sudah tersedia di perangkat, dengan Inter sebagai cadangan. Teks lisensi distribusi disertakan di [pemberitahuan pihak ketiga](public/licenses/NOTICE.txt).

Dokumentasi ini mengikuti [templat pengumpulan AXIS](https://github.com/axis-competition/submission-template).
