# TeamOur

**AXIS 2026 | Frontend Development Competition | GALAKSI 2026**

| Informasi | Keterangan |
| --- | --- |
| Kategori | C - Collaborative Digital Enterprise Platform |
| Identitas peserta | Disimpan terpisah dari repositori |
| Status | Demo statis di GitHub Pages |

[Buka TeamOur](https://alzakki624-afk.github.io/TeamOur/) · [Coba latihan interaktif](https://alzakki624-afk.github.io/TeamOur/#/panduan) · [Panduan penggunaan](docs/PANDUAN-PENGGUNAAN.md)

![Dasbor Project Aurora dalam mode Clear](public/demo-clear.webp)

## 1. Ringkasan proyek

Keterlambatan satu tugas dapat menahan beberapa anggota sekaligus. Dalam Project Aurora, pekerjaan integrasi belum dapat dimulai karena format respons autentikasi belum disepakati. Ketua tim perlu tahu siapa yang terdampak, kapasitas siapa yang tersedia, serta hasil apa yang siap ditinjau.

TeamOur menghubungkan penugasan, bukti hasil kerja, dan keputusan pemulihan. Pilih ruang Usaha, Organisasi, Pendidikan, atau Umum. Jenis ruang menyesuaikan contoh proyek. Anggota bekerja sesuai peran dan keanggotaan proyek, tanpa syarat institusi atau nomor mahasiswa.

## 2. Kategori studi kasus

TeamOur masuk kategori C. Setiap proyek memiliki pengelola, anggota, tahap, dan tenggat. Papan tugas menjelaskan tanggung jawab tiap anggota. Laporan merangkum kemajuan serta keputusan tim.

## 3. Fitur utama

| Fitur | Pengguna | Kegunaan |
| --- | --- | --- |
| Ruang kerja dan anggota | Owner | Membuat ruang kerja, menambah akun simulasi, mengelola kapasitas dan peran |
| Proyek dan papan | Owner, Project Manager | Menentukan lingkup, jadwal, prioritas, penanggung jawab, dan dependensi |
| Tugas saya | Semua peran | Mencatat progres, mengirim tautan atau lampiran, melaporkan hambatan |
| Pusat bukti | Pengelola dan anggota | Membandingkan versi kiriman dan catatan. Peninjau bisa menyetujui atau meminta revisi |
| Pusat analisis dan risiko | Semua peran | Melihat beban dan dampak hambatan. Keputusan pemulihan hanya oleh pengelola |
| Aktivitas dan notifikasi | Semua peran | Menelusuri perubahan sesuai proyek dan membuka objek terkait |
| Laporan | Semua peran | Membandingkan periode, mengunduh CSV dan mencetak A4 |
| Pencarian | Semua peran | Menemukan anggota, risiko, dan tugas. Gunakan Ctrl+K atau Cmd+K |

## 4. Teknologi yang digunakan

- React, TypeScript, Vite, CSS Grid, Flexbox, dan SVG. Font, ikon, dan ilustrasi disajikan dari aplikasi.
- Data contoh disusun dalam `src/seed.ts`. Setiap browser menyimpan salinan sendiri di localStorage. Sesi aktif disimpan di sessionStorage. Tab dari alamat yang sama menerima perubahan melalui peristiwa storage.
- `src/store.ts` memeriksa izin, menggabungkan perubahan dengan riwayat, dan menghitung ulang pemicu risiko. `src/work` menangani tugas dan bukti. `src/community` menangani anggota, notifikasi, dan pengaturan. `src/insights` menangani analisis dan pelaporan.
- Rekomendasi berasal dari aturan dan kondisi proyek lokal. Tidak ada layanan eksternal, token, atau pengaturan lingkungan yang dibutuhkan.
- Demo statis memakai identitas simulasi. Undangan berlaku di browser yang sama tanpa pengiriman email. Gunakan nama, email, dan tautan contoh saja. Mode tim opsional memakai server Node terpisah. Baca [panduan mode tim](server/README.md) sebelum mencobanya.
- GitHub Pages menyajikan hasil build statis dari cabang `gh-pages`. Cabang `main` berisi kode sumber. Rute memakai fragmen URL agar tautan tetap dapat dibuka setelah penyegaran halaman.

## 5. Alur pengguna

1. Pilih **Project Manager** lalu **Masuk**. Periksa angka Project Aurora di dasbor.
2. Pilih **Pusat analisis** untuk melihat empat tugas yang menunggu Backend API. Periksa kapasitas Budi di **Tim**.
3. Buka **Proyek**, pilih Project Aurora, lalu buka **Papan**. Buat tugas untuk Citra dengan Andi sebagai peninjau. Biarkan Wajib bukti aktif.
4. Tekan profil, pilih **Citra**, lalu buka **Tugas saya**. Ubah progres dan kirim tautan HTTPS beserta deskripsi hasil.
5. Kembali sebagai **Andi**. Di **Bukti**, minta revisi dengan alasan atau setujui pekerjaan. Progres terverifikasi berubah setelah persetujuan.
6. Buka **Risiko** dan pilih hambatan integrasi. Minta saran pemulihan, periksa salah satu opsi, lalu setujui. Tugas tindak lanjut muncul di papan.
7. Periksa **Aktivitas** dan **Laporan**. Pilih periode untuk riwayat, lalu gunakan **Cetak atau simpan PDF**.
8. Untuk mengulang demo, masuk sebagai Eka di Aurora Digital Lab. Buka **Pengaturan** dan pilih **Atur ulang data demo**. Konfirmasi hanya mengganti data di ruang contoh tersebut. Ruang lain tetap tersimpan.

Panduan lebih lengkap tersedia di [Panduan penggunaan](docs/PANDUAN-PENGGUNAAN.md).

## 6. Menjalankan karya

Gunakan Node.js 22.12 atau lebih baru. Pengembangan dilakukan dengan Node.js 24.18 dan npm 11.16.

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

Pengujian interaksi memakai Google Chrome lokal dan profil peramban terpisah. Server uji dijalankan otomatis bila port pengembangan belum dipakai. Gunakan alamat HTTP yang tampil saat pratinjau, karena membuka berkas HTML langsung tidak menjalankan modul aplikasi.

## 7. Pengujian fungsional

| Skenario | Hasil yang diharapkan | Hasil lokal |
| --- | --- | --- |
| Ringkasan awal | Data proyek konsisten | Skor 85, 25% terverifikasi, target 25%, 3 risiko terbuka |
| Validasi relasi | Menolak relasi melingkar | Uji aturan dependensi lulus |
| Proses bukti | Tugas terkait baru dibuka setelah hasil diterima | Kirim, revisi, kirim ulang, dan setujui lulus di Chrome desktop dan ponsel simulasi |
| Pemulihan | Opsi disetujui membuat tugas dan menyimpan keputusan | Tugas bertahan setelah halaman dimuat ulang |
| Akses papan ketik | Fokus dapat dilihat dan panel dapat ditutup | Panel tema dan tugas ditutup dengan Escape |
| Responsivitas | Panel samping berubah menjadi panel bawah | Diuji di desktop 1440 x 900 dan ponsel simulasi 390 x 844 |
| Cetak | Panel navigasi tidak masuk laporan | Ringkasan dan lampiran riwayat di A4 |

Lihat [status revisi dan cakupan pengujian](docs/STATUS-REVISI.md). Pengujian dilakukan lewat browser, tanpa perangkat fisik atau uji pengguna lapangan.

## 8. Tautan karya

| Berkas | Status |
| --- | --- |
| Aplikasi | [TeamOur di GitHub Pages](https://alzakki624-afk.github.io/TeamOur/) |
| Repositori | [Kode sumber TeamOur](https://github.com/alzakki624-afk/TeamOur) |
| Video demo | Rekaman lokal 2 menit 39,6 detik |
| Dokumen ringkasan | Dokumen empat halaman disimpan terpisah dari repositori |

Lihat [daftar persiapan pengumpulan](docs/CHECKLIST-PENGUMPULAN.md).

## 9. Akun demonstrasi untuk juri

Gunakan kartu pilihan akun pada halaman masuk. Formulir akan terisi otomatis. **Owner** membuka akun Eka, **Project Manager** membuka akun Andi, dan **Member** membuka akun Citra. Budi serta Deni tersedia melalui Bantuan akun demo atau profil. Semua akun ini fiktif.

## 10. Tim pengembang

Identitas peserta dan institusi hanya dicantumkan dalam dokumen pendaftaran terpisah.

## 11. Lisensi dan atribusi

Desain lambang, ilustrasi Aurora, dan tata letak dibuat khusus untuk TeamOur. Referensi yang diberikan digunakan sebagai acuan komposisi. Kode karya belum diberi lisensi distribusi oleh tim.

Ilustrasi langit, orbit, dan pegunungan dibuat di Canvas. Sumber gambarnya tersedia dalam `scripts/render-aurora.mjs`. Aplikasi menyajikan hasil render WebP agar perangkat pengguna tidak perlu menghitung gambar saat masuk.

React, React DOM, dan Scheduler memakai lisensi MIT. Ikon berasal dari Lucide. Plus Jakarta Sans dibuat oleh kontributor proyek Plus Jakarta Sans dan memakai SIL Open Font License 1.1. Teks lisensi distribusi disertakan di [pemberitahuan pihak ketiga](public/licenses/NOTICE.txt).

Dokumentasi ini mengikuti [templat pengumpulan AXIS](https://github.com/axis-competition/submission-template).
