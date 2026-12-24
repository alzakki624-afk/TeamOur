# Aplikasi Manajemen Proyek dan Kolaborasi Tim Cerdas Berbasis Verifikasi Bukti, Analisis Risiko, dan Keseimbangan Beban Kerja

## TeamOur

> dibaca **TIMUR** - *Teknologi Inovasi Mahasiswa Universitas Islam Negeri Sultan Syarif Kasim Riau*.

> AXIS 2026 | Frontend Development Competition | GALAKSI 2026

**[Vercel · Kerja tim](https://teamour.vercel.app/)** &nbsp; · &nbsp; **[GitHub Pages · Latihan lokal](https://alzakki624-afk.github.io/TeamOur/)**

[Coba dengan dua akun](#5-alur-pengguna) · [Penjelasan sistem](docs/PENJELASAN-SISTEM.md) · [Rilis v1.0.0](https://github.com/alzakki624-afk/TeamOur/releases/tag/v1.0.0)

| Identitas karya | Keterangan |
| --- | --- |
| Kategori | C. Collaborative Digital Enterprise Platform |
| Tim | TeamOur |
| Perguruan tinggi | Universitas Islam Negeri Sultan Syarif Kasim Riau |
| Status proyek | Situs utama di Vercel mendukung kerja tim lintas perangkat. Versi lokal di GitHub Pages tersedia untuk latihan mandiri. |

## 1. Ringkasan Proyek

Panitia pameran perlu mencetak denah pagi ini. Desainer sudah mengirim berkas, tetapi koordinator masih meminta perbaikan. Di percakapan grup, petugas cetak sulit memastikan versi mana yang boleh dipakai. TeamOur memperlihatkan **siapa yang mengerjakan, bukti mana yang disetujui, dan pekerjaan apa yang masih menunggu**.

Pemilik usaha, pengurus organisasi, kelompok belajar dan tim umum dapat membagi pekerjaan, menentukan urutan tugas, lalu memeriksa hasilnya. Ketika satu tugas terhambat, koordinator dapat menelusuri dampaknya dan membandingkan kapasitas anggota sebelum mengubah penugasan.

![Beranda TeamOur dengan ringkasan pekerjaan, grafik aktivitas dan daftar tindakan](public/preview-clear.webp)

## 2. Kategori Studi Kasus

**Kategori C. Collaborative Digital Enterprise Platform** dipilih karena pekerjaan satu anggota memengaruhi pekerjaan anggota lain. Pembagian tugas, pemantauan progres dan ringkasan aktivitas terhubung melalui satu proyek. Pada contoh pameran, persetujuan denah memenuhi prasyarat cetak sekaligus mencatat keputusan peninjau.

## 3. Fitur Utama

**Kapan pekerjaan berikutnya boleh dimulai?** Di TeamOur, pelaksana melihat apa yang kurang sebelum mengirim hasil. Peninjau dapat memeriksa akibat keputusannya. Koordinator dapat membedakan pekerjaan yang tinggal menunggu satu persetujuan dari pekerjaan yang membutuhkan beberapa keputusan.

| Pertanyaan | Langkah di aplikasi | Hasil yang terlihat |
| --- | --- | --- |
| Apakah bukti sudah lengkap? | **Tugas saya → Kirim bukti** | Daftar periksa berubah saat deskripsi, tautan atau berkas dan syarat yang diminta diisi. Saat revisi memakai tautan lama, pelaksana mendapat pengingat untuk mengecek pembaruan. |
| Apa yang berubah setelah revisi? | **Bukti → Perubahan sejak versi** | Cocokkan alasan revisi dengan syarat yang perlu diperiksa lagi. TeamOur membedakan berkas yang sekadar berganti nama dari berkas dengan isi berbeda. |
| Apa yang berubah jika saya setuju? | **Bukti → Menunggu → Setujui bukti** | Pratinjau menunjukkan persentase sebelum dan sesudah serta tugas lanjutan, pelaksana dan syarat yang tersisa. Pilih **Batal** untuk memeriksa ulang. |
| Siapa yang perlu memutuskan bersama? | **Laporan → Ringkasan → Waktu tinjauan** | Bagian **Menunggu beberapa keputusan** mengelompokkan bukti menurut tugas yang menunggu. Buka setiap versi dari kelompok untuk memeriksa hasilnya. |
| Tim hanya sempat memeriksa dua bukti. Mana dahulu? | **Laporan → Ringkasan → Waktu tinjauan → Simulasi giliran** | Bandingkan prioritas tenggat dengan jumlah tugas yang bisa dilanjutkan hari ini. Periksa beban pelaksana dan uji alternatif jika satu bukti harus direvisi. |
| Siapa yang bisa mengambil alih? | **Risiko** dan **Beban tim** | Telusuri dampak keterlambatan ke tugas lain. Bandingkan sisa jam anggota dan simulasikan perpindahan sebelum menerapkannya. |
| Bagaimana jika rekan mengedit saat koneksi saya putus? | **Periksa sinkronisasi → Bandingkan tugas dengan server** | Periksa nilai awal, salinan Anda dan data terbaru. Pilih bidang yang tidak bentrok, tinjau hasilnya, lalu kirim perubahan terpilih. |

**Coba saat kedua bukti masih menunggu.** Jadikan persetujuan denah dan anggaran sebagai syarat untuk mencetak. Jika tugas cetak dijadwalkan hari ini, simulasi satu persetujuan menghasilkan nol tugas siap. Dua persetujuan membuka satu tugas. Uji revisi anggaran untuk melihat akibatnya tanpa mengubah status satu pun. Hanya peninjau yang berwenang dapat menyetujui kiriman.

[Contoh tiga tugas dan dua peninjauan](docs/PENJELASAN-SISTEM.md#ketika-satu-keputusan-belum-cukup) · [Simulasi dan batasnya](docs/PENJELASAN-SISTEM.md#simulasi-giliran) · [Cara perhitungan](docs/PENJELASAN-SISTEM.md#cara-membaca-angka) · [Pemulihan draf](docs/PENJELASAN-SISTEM.md#memulihkan-perubahan-bersama)

### Peta fitur dan peran

| No. | Fitur | Peran pengguna | Keterangan |
| --- | --- | --- | --- |
| 1 | Beranda dan navigasi | Semua pengguna | Pilih proyek untuk melihat progres, tindakan mendesak dan aktivitas. Di ponsel, menu tambahan tersedia di **Lainnya**. |
| 2 | Pencarian dan filter | Semua pengguna | Cari tugas, bukti, diskusi dan risiko dengan `Ctrl+K` atau `⌘+K`. Saring hasil dan buka rincian yang sesuai. |
| 3 | Ruang kerja | Pemilik | Pilih jenis ruang, atur anggota, peran, keterampilan dan jam tersedia. Ruang usaha dan organisasi dapat dibuat tanpa data kampus. |
| 4 | Proyek dan papan | Anggota aktif dapat membuat proyek | Dalam proyek yang Anda kelola, tetapkan tim, jadwal, pelaksana, peninjau, subtugas dan prasyarat. Pantau setiap tahap pada papan. |
| 5 | Tugas saya dan diskusi | Pelaksana | Mulai tugas, perbarui progres, laporkan hambatan, tanyakan kebutuhan dan kirim bukti. |
| 6 | Tinjauan bukti | Peninjau | Cocokkan kriteria dan acuan, bandingkan versi, alihkan peninjauan, minta revisi dengan alasan, atau setujui kiriman. Koreksi keputusan tersedia selama masih diizinkan. |
| 7 | Beban tim | Pengelola | Bandingkan kebutuhan jam kerja dengan ketersediaan. Simulasikan perpindahan tugas sebelum menerapkannya. |
| 8 | Pusat analisis dan risiko | Tim proyek | Telusuri pekerjaan yang ikut tertahan, tinjau saran pemulihan dan periksa kembali penyebabnya. |
| 9 | Aktivitas dan laporan | Tim proyek | Baca riwayat keputusan, ukur waktu tinjauan, simulasikan urutan pemeriksaan, bandingkan perubahan rencana, unduh CSV dan cetak laporan ke PDF. |
| 10 | Alat kerja | Tim proyek | Gunakan [30 alat sesuai kebutuhan](docs/PENJELASAN-SISTEM.md#30-alat-kerja), misalnya untuk membagi dana, menilai kapasitas atau meninjau hasil belajar. |
| 11 | Asisten dan Smart Knowledge | Semua pengguna | Temukan petunjuk dan periksa proyek secara lokal. Percakapan daring dan analisis lampiran memerlukan layanan yang dikonfigurasi. |
| 12 | Notifikasi, profil dan pengaturan | Semua pengguna | Buka pemberitahuan dari ikon lonceng, ubah profil dan atur ukuran teks, tampilan, navigasi serta cadangan. |
| 13 | Rencana dan serah terima | Pengelola dan tim proyek | Bandingkan pelaksanaan dengan rencana tersimpan, salin ringkasan giliran dan kumpulkan bukti yang disetujui untuk penerima. |
| 14 | Akses lintas ruang | Anggota layanan bersama | Terima undangan dengan akun yang sama. Pilih ruang tujuan sebelum membuka atau membuat proyek. |
| 15 | Bantuan dan administrasi | Pelapor dan admin situs | Laporkan kendala, ikuti tanggapan dan nilai bantuan. Admin situs memantau gangguan dan akses akun secara terpisah dari pekerjaan tim. |

[Lihat batas hak akses](docs/PENJELASAN-SISTEM.md#data-dan-hak-akses) · [Lihat tampilan desktop dan ponsel](docs/PENJELASAN-SISTEM.md#desain-layar)

## 4. Teknologi yang Digunakan

| Bagian | Implementasi |
| --- | --- |
| Antarmuka | React, TypeScript, Vite, HTML, CSS Grid, Flexbox, SVG dan ikon Lucide. |
| Situs utama | Vercel Functions memeriksa sesi, keanggotaan dan izin. PostgreSQL di Neon menyimpan akun dan pekerjaan tiap ruang. |
| Versi lokal | GitHub Pages menjalankan aplikasi statis. Akun dan pekerjaan tersimpan di profil peramban pada alamat tersebut, terpisah dari Vercel. |
| Server mandiri | Satu tim dapat menjalankan layanan Node.js dengan direktori data privat. |
| Pengujian | Vitest untuk aturan aplikasi, Node.js Test Runner untuk server dan Playwright untuk interaksi peramban. |

## 5. Alur Pengguna

**Tujuan uji** adalah memastikan petugas cetak dapat mulai setelah denah disetujui. Siapkan dua alamat email berbeda dan dua perangkat atau dua profil peramban agar sesi pemilik dan pelaksana terpisah. Gunakan data latihan.

1. **Pemilik membuat ruang.** Saat pendaftaran dibuka, di Vercel pilih **Daftar**. Isi nama, ruang **Panitia Pameran**, jenis **Organisasi**, jam kerja, email dan kata sandi sedikitnya 12 karakter. Pilih **Buat ruang kerja**. Buka **Profil saya → Verifikasi email** dan ikuti tautan yang diterima.
2. **Pemilik menambahkan Citra.** Buka **Ruang kerja → Tambah anggota**. Jika Citra sudah punya akun, pilih **Undang pengguna TeamOur** dan ketik emailnya. Jika belum, pilih **Daftarkan anggota baru** dan isi nama serta emailnya. Pilih peran **Anggota**, lalu **Lanjut ke undangan**. Pilih **Kirim undangan lewat email** setelah verifikasi email pemilik, atau **Buat tautan** dan bagikan secara pribadi.
3. **Citra bergabung.** Buka undangan di peramban kedua atau pilih **Gabung tim** dan tempel tautan. Pengguna baru memilih **Daftar dan bergabung** dengan sandi yang dibuat sendiri. Pengguna terdaftar memakai email terverifikasi dan sandi lama. Jika sudah masuk, buka **Akun saya → Ruang & undangan**, periksa nama pemilik serta peran, lalu pilih **Terima undangan**. Undangan berlaku sekali selama 24 jam. Tidak ada ruang tambahan yang dibuat saat bergabung.
4. **Pemilik membagikan proyek.** Di **Proyek → Buat proyek**, pilih **Proyek kosong**. Beri nama **Pameran Kampus**, pilih status **Aktif** dan tentukan rentang hari ini sampai pekan depan. Di **Tim**, sertakan pemilik dan Citra lalu **Simpan proyek**. Citra kini dapat membuka proyek dari akunnya.
5. **Pemilik menyusun dua tugas.** Di **Papan → Buat tugas**, buat **Susun denah** untuk Citra mulai hari ini. Di **Bukti dan tinjauan**, aktifkan **Wajib bukti** dan pilih pemilik sebagai peninjau. Buat tugas kedua **Cetak denah**. Di **Induk dan prasyarat**, pilih **Susun denah** sebagai prasyarat. Periksa tulisan **Menunggu Susun denah**.
6. **Citra mengirim hasil.** Di **Tugas saya**, pilih proyek tadi. Jika tugas berstatus **Belum mulai**, tekan **Mulai tugas**. Pilih **Kirim bukti**, isi deskripsi dan tautan HTTPS yang dapat dibuka peninjau, lalu kirim. Status berubah menjadi **Ditinjau**.
7. **Pemilik meninjau hasil.** Buka **Bukti → Menunggu**. Periksa hasil dan centang kriteria yang terpenuhi jika ada. Pilih **Setujui bukti**, periksa perubahan dari 0% menjadi 50%, lalu pilih **Konfirmasi persetujuan**. Prasyarat cetak terpenuhi. Jika hanya ada dua tugas utama dan satu sudah terverifikasi, **Beranda** menunjukkan progres 50%. Lihat jejak keputusan di **Aktivitas**.

[Ikuti skenario lengkap dengan hambatan dan revisi](docs/PENJELASAN-SISTEM.md#proses-kerja) atau [lihat batas akses dan cara membagikan proyek](docs/PENJELASAN-SISTEM.md#data-dan-hak-akses).

**Bekerja dengan tim lain di Vercel.** Semua anggota aktif dapat membuat dan memimpin proyek baru bersama rekan satu ruang. Buka **Akun saya → Ruang & undangan** untuk berpindah tim. Saat pendaftaran ruang dibuka, akun terverifikasi juga bisa membuat ruang lain dan mengundang orang baru sebagai pemilik ruang tersebut.

**Latihan lokal di satu peramban.** Di **GitHub Pages**, buka **Daftar**, isi formulir dan pilih **Buat akun dan masuk**, lalu **Ruang kerja → Tambah anggota lokal**. Ikuti langkah 4 sampai 7 dengan berganti profil melalui **Akun saya**. Kedua profil memakai satu akun lokal. Simpan cadangan sebelum membersihkan peramban. Akun dan pekerjaan ini tidak tersinkron ke Vercel.

## 6. Menjalankan Karya

**Situs utama** dapat dibuka langsung tanpa instalasi. Untuk menjalankan versi lokal dari kode sumber, gunakan Node.js 24.4 atau lebih baru dalam lini 24 dan npm. Buka terminal di folder yang memuat `package.json`.

```sh
npm ci
npm run dev
```

Buka alamat yang dicetak Vite. Hentikan proses dengan `Ctrl+C`. Untuk memeriksa hasil produksi statis, jalankan dua perintah berikut secara berurutan.

```sh
npm run build
npm run preview
```

Di Windows, gunakan `npm.cmd` bila PowerShell memblokir `npm.ps1`. Arsip web pada rilis juga bisa diekstrak ke direktori yang dilayani server HTTP statis. Untuk menjalankan layanan tim, lihat [Vercel dan Neon](docs/PENJELASAN-SISTEM.md#vercel-dan-neon) atau [server mandiri](docs/PENJELASAN-SISTEM.md#server-mandiri).

**Pengelolaan situs di Vercel.** Satu akun terverifikasi yang ditunjuk melalui `TEAMOUR_SITE_ADMIN_ID` langsung masuk ke **Pusat admin**. Akun lain tetap masuk ke ruang kerja masing-masing. Admin dapat meninjau pemakaian layanan dan cadangan, menjeda pembuatan ruang, mengelola sesi dan akses akun, melengkapi cadangan harian, memprioritaskan laporan terhambat, menjawab pelapor dan mengevaluasi kepuasan atas bantuan. Hak ini tidak membuka proyek, pesan pribadi atau kata sandi. Pengalihan pemilik ruang tidak memindahkan hak admin situs.

Akun admin situs langsung membuka **Ringkasan** untuk memantau tren laporan, jawaban, penilaian dan cadangan. Gunakan **Ctrl + K** untuk menemukan pengguna atau menu. Pada ponsel, gunakan kaca pembesar di kanan bawah.

Pemilik terverifikasi mengurus ruang sendiri melalui **Pengaturan → Data → Kelola akses tim**. Pengguna terverifikasi dapat memilih **Bantuan admin situs** untuk masalah aplikasi atau **Bantuan tim** untuk bantuan ruang. Pengguna dapat mengaktifkan suara di **Pengaturan → Notifikasi → Atur notifikasi**. Lihat [penetapan admin dan batas akses](docs/PENJELASAN-SISTEM.md#admin-situs-di-vercel).

## 7. Pengujian Fungsional

Pemeriksaan terbaru mencakup **462 uji aplikasi dalam 40 berkas, 119 uji server dan penghubung, serta 23 skenario Chrome**. Semuanya lulus secara lokal. Untuk menguji simulasi, kami membandingkan hasil pilihan TeamOur dengan semua kombinasi yang memenuhi batas pada 80 susunan prasyarat. [Rincian pengujian dan batasnya](docs/PENJELASAN-SISTEM.md#pengujian) memisahkan hasil terbaru dari 147 skenario Chrome pada versi sebelumnya.

Untuk memeriksa kolaborasi dengan akun sungguhan, ikuti [alur dua akun](#5-alur-pengguna). [GitHub Actions](.github/workflows/availability.yml) menjadwalkan pemeriksaan Vercel dan GitHub Pages setiap empat jam.

| Skenario | Hasil yang diharapkan | Hasil aktual | Status |
| --- | --- | --- | --- |
| Buka menu utama dari akun baru | Pengguna bisa menyiapkan anggota dan proyek | Ruang kerja, Proyek dan Papan dapat dibuka dari akun lokal baru di GitHub Pages. | Lulus |
| Bagikan pekerjaan yang saling bergantung | Tugas kedua menunggu hasil pertama | Papan menampilkan **Menunggu Susun denah**. | Lulus |
| Kirim dan setujui bukti | Pelaksana dan peninjau melihat perubahan status | Kiriman masuk ke **Menunggu**, lalu tampil di **Diterima** setelah dikonfirmasi. | Lulus |
| Minta revisi | Alasan wajib diisi dan versi baru dapat dinilai | Uji dua peran menolak alasan kosong, menerima pengiriman ulang dan membuka tugas lanjutan setelah persetujuan. | Lulus |
| Navigasi papan ketik | Pencarian dapat dibuka dan fokus kembali setelah panel ditutup | Skenario pintasan pencarian, `Esc` dan pemulihan fokus lulus. | Lulus |
| Tampilan mobile | Tugas dan bukti dapat ditangani di layar sempit | Alur dua peran selesai pada simulasi ponsel 390 × 844 piksel. | Lulus |
| Batalkan keputusan sebelum disimpan | Pembatalan tidak mengunci tugas | Pratinjau menunjukkan perubahan dari 0% ke 50%. Bukti masih menunggu setelah dibatalkan. | Lulus |
| Buka dua syarat cetak | Peninjau dapat memilih bukti anggaran dari satu kelompok | Versi anggaran terbuka dan pratinjau menyebut satu syarat lagi. | Lulus |
| Bandingkan prioritas saat waktu terbatas | Hasil menyesuaikan tujuan tanpa menyimpan keputusan | Pada lebar 375 dan 1440 piksel, pilihan berubah saat prioritas diganti. Mengeluarkan satu bukti mengembalikan alternatif yang masih dapat ditinjau. | Lulus |
| Ganti nama satu dari dua salinan berkas identik | Berkas lain tetap dikenali | Pengujian mencatat satu perubahan nama meski urutan berkas juga berubah. | Lulus |
| Putuskan permintaan modul saat membuka aplikasi | Pengguna dapat memulai ulang tanpa kehilangan alamat | Tombol **Coba lagi** dapat dijangkau dengan Tab dan Enter di layar kecil. | Lulus |
| Sesuaikan lebar panel | Tab, kolom dan tombol tidak terpotong | Tinggi kontrol dalam kelompok sejajar dan tombol formulir tetap dapat dijangkau pada empat ukuran layar. | Lulus |

[Lihat cakupan pengujian, perintah dan batas pengukuran](docs/PENJELASAN-SISTEM.md#pengujian).

## 8. Tautan Karya

| Materi | Akses |
| --- | --- |
| Buka aplikasi | **[Vercel · Kerja tim](https://teamour.vercel.app/)** &nbsp; · &nbsp; **[GitHub Pages · Latihan lokal](https://alzakki624-afk.github.io/TeamOur/)** |
| Repositori kode sumber | [alzakki624-afk/TeamOur](https://github.com/alzakki624-afk/TeamOur) |
| Arsip rilis awal | [TeamOur v1.0.0](https://github.com/alzakki624-afk/TeamOur/releases/tag/v1.0.0) |
| Dokumentasi | [Penjelasan sistem lengkap](docs/PENJELASAN-SISTEM.md) |
| Ringkasan PDF | `Ringkasan-TeamOur.pdf`, 5 halaman A4. Disimpan terpisah untuk pengumpulan. |
| Video demonstrasi | `TeamOur-AXIS-2026.mp4`, 2 menit 12 detik. Animasi vertikal 4K dengan narasi dan takarir bahasa Indonesia. Video disimpan lokal dan tautan untuk juri belum dipublikasikan. |

## 9. Akun Demonstrasi untuk Juri

TeamOur tidak menyediakan akun bawaan. Untuk mencoba [alur dua akun di Vercel](#5-alur-pengguna), hanya pemilik yang memilih **Daftar**. Pelaksana bergabung melalui undangan. Jika pembuatan ruang baru sedang dijeda, akun lama tetap dapat masuk dan penerima undangan tetap dapat mengaktifkan akun. Untuk menilai kedua peran sendiri tanpa undangan, gunakan pilihan latihan lokal di GitHub Pages. Bila panitia memerlukan akun khusus, kredensial disampaikan melalui kanal privat panitia.

## 10. Tim Pengembang

**TeamOur** dari Program Studi Sistem Informasi, Fakultas Sains dan Teknologi, Universitas Islam Negeri Sultan Syarif Kasim Riau.

| Peran | Nama lengkap | NIM |
| --- | --- | --- |
| Ketua | Ahmad Alzakki | 12450310498 |
| Anggota | Shalya Rahma Azzahra | 12450321247 |
| Anggota | M. Fikri Abdillah Pratama | 12450313448 |

## 11. Lisensi dan Atribusi

Kode asli TeamOur menggunakan [Lisensi MIT](LICENSE). Penggunaan, perubahan, penjualan dan distribusi salinan diizinkan dengan tetap menyertakan pemberitahuan hak cipta dan izin MIT pada salinan atau bagian substansial kode. Perangkat lunak disediakan tanpa jaminan. Pustaka, font dan aset pihak ketiga mengikuti lisensinya masing-masing.

Lambang dan antarmuka dirancang untuk TeamOur. Susunan README mengacu pada [templat resmi AXIS 2026](https://github.com/axis-competition/submission-template).

React, React DOM, Scheduler dan fflate menggunakan lisensi MIT. Ikon berasal dari Lucide. Plus Jakarta Sans dan Inter menggunakan SIL Open Font License 1.1. PDF.js menggunakan Apache-2.0. [Pemberitahuan pihak ketiga](public/licenses/NOTICE.txt) memuat teks lisensi aset yang disertakan. Pustaka [web-push](https://github.com/web-push-libs/web-push) di server menggunakan MPL-2.0. Paket server menyertakan atribusi dependensinya di `SERVER-LICENSES.txt`.
