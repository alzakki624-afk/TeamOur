# TeamOur | Revisi audit kedua

22 Desember 2026

## Cara membaca laporan

Nomor T mengacu pada 198 temuan audit kedua. Nomor F mengacu pada 22 usulan fitur audit yang sama. Tabel pertama mengelompokkan pekerjaan menurut alur agar setiap perubahan dapat ditelusuri. Satu kelompok bisa memiliki beberapa pengujian. Pencatatan di tabel tidak berarti setiap nomor sudah diuji terpisah pada perangkat fisik.

- [Panduan penggunaan](PANDUAN-PENGGUNAAN.md) memuat alur kerja dan nama menu.
- [Konfigurasi server privat](../server/README.md) menjelaskan penyimpanan bersama dan pengiriman email.
- [Riwayat revisi pertama](STATUS-REVISI.md) memakai penomoran audit terdahulu.

## Perubahan untuk pengguna

| Bagian | Temuan | Perubahan |
| --- | --- | --- |
| Risiko berulang | T001 | ID dengan nomor kejadian diterima oleh penyimpanan, rute, impor dan server. Uji satu hambatan sampai kejadian ketiga dan muat ulang. |
| Pemulihan data | T002, T003, T078, T143, T161 | Unduhan darurat memuat indeks dan bagian data. Pemulihan memeriksa setiap ruang, memisahkan kesalahan, menghitung isi proyek yang dipilih dan menyalin pelaku riwayat yang terkait. Tanggal pemeriksaan dan peringatan penggantian ditampilkan. |
| Kiriman dan rute | T004, T005, T018, T048, T129, T151 | Pusat bukti membedakan tugas dan versi kiriman. URL, pilihan proyek, riwayat dan pembaruan antrean mengacu pada ID yang sama. Tautan tak cocok menampilkan kondisi kosong. |
| Riwayat risiko | T006, T032, T033, T034, T079, T080, T081, T162 | Kasus yang tidak ada ditolak. Arsip membekukan tindakan. Riwayat menyimpan penyebab, aktor, waktu pembukaan, tinjauan dan nomor kejadian. Penanganan lanjutan bisa dimulai sesudah verifikasi. |
| Kapasitas | T007, T008, T025, T026, T027, T035, T059, T063, T065, T066, T085, T153, T157 | Periode dan cakupan dipertahankan saat membuka profil. Beban proyek dan total dipisahkan. Simulasi memeriksa tanggal, cuti, jam khusus dan minggu yang terdampak. Periksa kelayakan orang yang disarankan sebelum pengalihan. |
| Kesehatan dan progres | T009, T010, T011, T024, T061, T083, T084 | Tenggat memakai kapasitas yang tersisa. Target, progres terverifikasi dan waktu berlalu punya ukuran berbeda. Pekerjaan awal dan tugas dalam tinjauan dipisahkan dari tugas yang siap dikerjakan. |
| Aturan tugas | T012, T014, T015, T016, T046, T082 | Aksi kerja mengikuti status proyek dan ruang. Revisi opsional tetap harus dikirim. Perubahan orang tidak menghapus kewajiban bukti. Pekerjaan mendatang memakai konteks tanggal. |
| Penyimpanan bersama | T013, T030, T031 | Panel dan draf menunggu konfirmasi penyimpanan. Status pengiriman, konflik, perubahan tertunda dan undangan terikat akun ditampilkan. |
| Pembuatan proyek | T017, T023, T047, T055, T056, T057, T058, T152 | Anggota dipilih secara eksplisit. Templat membagi beban dan menjadwalkan prasyarat lebih dulu. Kedua batas tanggal, tahap tertunda dan tugas tanpa tahap diperiksa. |
| Draf dan konflik | T019, T020, T021, T022, T051, T052, T053, T054, T068, T069 | Kunci draf mencakup tujuan, akun dan ruang. Pindah proyek, pembatalan, pemulihan dengan pengganti, perubahan bersamaan dan lampiran diperiksa sebelum menghapus isian. |
| Sebutan dan penerima | T028, T073 | Notifikasi baru menyimpan ID penerima saat peristiwa terjadi. Riwayat lama memakai informasi anggota yang tersedia ketika migrasi. |
| Kotak masuk | T029, T074, T075, T159, T160, T172, T180 | Tenggat dihitung dari tugas aktif. Pembaruan berkala memeriksa masa tunda. Pencarian, filter, halaman, jenis peristiwa, waktu dan indikator dibaca dipertahankan. |
| Analisis dan keputusan | T036, T037, T038, T086, T087, T107, T163, T164 | Rute memilih tugas sumber, diagram menyertakan prasyarat lain, dan opsi menampilkan perbedaan. Draf mengikuti opsi terpilih. Penyelesaian otomatis dipisahkan dari keputusan orang. |
| Gerakan dan gestur | T039, T091, T092, T093, T094, T095, T165, T166, T168 | Tutup panel dari pegangan. Gestur dua jari diabaikan. Arah panel mengikuti ukuran layar. Area seret memeriksa kelayakan. Preferensi pengurangan gerak dan umpan balik tombol diperbarui. |
| Warna dan ikon | T040, T041, T042, T043, T096, T195, T196, T198 | Ikon, avatar, tombol dan status memakai pasangan warna per tema. Risiko nol memakai penanda tenang. Ikon beranda diteruskan ke judul halaman. |
| Beranda | T044, T045, T123, T124, T125, T126, T147, T148, T197 | Judul menampilkan langkah aktual untuk peran aktif. Kartu metrik mengarah ke tindakan tetap. Tinjauan, hambatan dan tenggat diprioritaskan. Riwayat terpisah dari aksi buat tugas. |
| Keputusan bukti | T049, T050 | Persetujuan memerlukan konfirmasi. Koreksi wajib beralasan, hanya untuk versi terbaru dan terkunci bila pekerjaan lanjutan dimulai. Pengalihan ke diri sendiri dibatasi. |
| Kartu dan status | T060, T062, T100, T101, T102, T104, T105, T106, T170, T173, T174, T175, T176, T177 | Arsip, status proyek, kapasitas, revisi, jam kerja dan progres ditampilkan sesuai konteks. Tab proyek, judul kelompok, avatar, ikon dan radius kartu mengikuti tata letak. |
| Ruang pertama | T064, T114, T116 | Pengguna dapat membuat proyek, membuka arsip atau mengundang anggota sesuai haknya. Ruang kosong menyediakan panduan dan tindakan pertama. |
| Navigasi kembali | T067, T076, T112, T113, T132, T134, T135 | Tautan sesudah masuk dan pilihan ruang dipertahankan. Kembali dari detail tugas memulihkan hasil pencarian dan fokus. Pintasan hambatan terpisah dari kata kunci pribadi. |
| Pengelolaan tim | T070, T071, T072, T077, T154, T155, T156, T158 | Perubahan nyata menentukan status formulir. Nama bisa dikoreksi. Tugas terkunci menampilkan petunjuk. Pengelola saat penutupan dan status undangan dipertahankan. |
| Laporan | T088, T089, T090, T179, T181 | Aktivitas dan perubahan periode dapat ditelusuri. Ekspor menyertakan rujukan tugas dan risiko. Grafik serta tipografi laporan cetak disesuaikan. |
| Pesan simpan | T097, T098, T141, T142 | Pesan memakai ruang di atas konten. Penghitung waktu berhenti saat fokus. Galat penting menunggu pengguna menutupnya. |
| Sistem visual | T099, T108, T169, T171, T178 | Ukuran dasar mengikuti peramban. Radius luar dan dalam berbeda. Status pasif, panah pemilih dan format jam desimal dibedakan. |
| Panel pendek | T103, T139, T140, T144 | Navigasi formulir memakai nama bagian dan indikator aktif. Tinggi bilah dan ruang aman disesuaikan. Uji masukan judul dan kartu risiko pertama pada 667 × 375. |
| Halaman masuk | T109, T110, T111, T115, T150, T182, T183, T184, T185 | Masuk memerlukan email dan kata sandi terdaftar. Pendaftaran membuat ruang kosong sesuai jenis yang dipilih. Ketersediaan dapat diatur di ruang kerja. |
| Orientasi | T117, T118, T119, T120, T121, T167, T186, T187 | Pratinjau memperlihatkan Beranda, Papan proyek dan Risiko. Panduan awal di Ruang kerja memberi pilihan untuk menambah anggota atau membuat proyek sendiri. Panduan Smart Knowledge tersedia setelah masuk. |
| Navigasi aplikasi | T122, T130, T131, T188, T189, T190, T191, T192 | Menu ponsel mengurangi duplikasi. Tablet menampilkan konteks ruang. Pilihan aktif dibedakan dari sorotan kursor, nama panjang ditangani, dan akun dibuka lewat satu kontrol. |
| Pencarian | T127, T128, T133, T136, T137, T138, T193 | Aktivitas bisa diteruskan ke daftar lengkap. Pencarian global memprioritaskan kecocokan, menjaga kata kunci dan memisahkan filter dalam panel yang dapat dibuka. |
| Pengujian antarmuka | T145, T194 | Skenario interaksi mencakup pergantian peran, fokus, riwayat dan muat ulang. Pengukuran kontras mencakup 20 halaman dan dua tema. |
| Batas penyimpanan | T146, T149 | Lampiran menampilkan ukuran dan sumber penyimpanan. Kompresi gambar dan pengelolaan sejumlah berkas tersedia sebelum kirim. Batas per kiriman dan kuota peramban tetap berlaku. |

## Cakupan fitur

| Kode | Fitur | Penerapan dan batas |
| --- | --- | --- |
| F01 | Panduan kerja pertama berdasarkan jenis ruang | Panduan dua langkah mengikuti jenis ruang. Pemilik bisa menunda langkah dan bekerja sendiri. |
| F02 | Status undangan yang bisa dilacak sampai aktivasi | Pengelola dapat melihat riwayat status, mencabut undangan dan menerbitkan tautan pengganti. Tautan dibagikan manual. |
| F03 | Pemulihan akun dan verifikasi alamat | Server privat mendukung tautan sekali pakai selama 15 menit. Pengiriman nyata memerlukan modul TEAMOUR_MAILER. Pengujian memakai pengirim dalam memori. |
| F04 | Riwayat cadangan yang diuji pulih | Lima versi unduhan terakhir disimpan di IndexedDB. Pemeriksaan format dilakukan sebelum penyimpanan. Waktu pemulihan yang berhasil dari ruang yang sama dicatat terpisah. |
| F05 | Pusat perubahan yang belum tersimpan | Pengaturan memisahkan draf sesi per ruang dan akun. Perubahan privat yang ditolak dapat diperiksa, diunduh atau dicoba lagi saat revisi masih sama. Antrean privat berakhir ketika tab ditutup. |
| F06 | Syarat penerimaan yang bisa dicentang | Syarat tugas dapat dicentang dan ditinjau per versi. Catatan revisi menyebut kriteria yang belum dipenuhi. |
| F07 | Kalender kapasitas per orang untuk beberapa minggu | Kapasitas mendukung pola harian, cuti, jam per tanggal, ringkasan empat minggu dan simulasi beberapa minggu. |
| F08 | Daftar keputusan lintas proyek sesuai peran | Beranda menyusun daftar tindak lanjut pada proyek yang dapat diakses. Tinjauan menampilkan usia kiriman. Setiap baris membuka objek terkait. |
| F09 | Pekerjaan berulang dengan pengecualian | Tugas mingguan atau bulanan dapat dibuat dengan pengecualian. Pembuatan dibatasi 52 pengulangan per tindakan. |
| F10 | Subtugas dengan status yang dapat dipantau | Subtugas satu tingkat memiliki status sendiri. Capaian proyek memakai tugas utama. Isi estimasi induk hanya untuk pekerjaan yang tidak dialokasikan ke subtugas. |
| F11 | Ubah beberapa tugas dengan pratinjau | Pengelola dapat mengubah prioritas dan pelaksana secara massal. Dampak dan alasan tugas dilewati terlihat sebelum konfirmasi. Pembatalan tersedia sebelum simpan. |
| F12 | Divisi, keterampilan dan peran proyek | Divisi, keahlian, fungsi proyek dan jadwal tersedia. Peran akses dibedakan dari fungsi pekerjaan. Tidak ada syarat NIM atau perguruan tinggi. |
| F13 | Tampilan tersimpan dan pencarian isi kerja | Pencarian ruang mendukung beberapa tampilan bernama, cuplikan teks serta penelusuran isi tugas, komentar dan metadata bukti. Papan menyimpan satu kombinasi per proyek. |
| F14 | Bandingkan versi dan pratinjau PDF | Bukti memiliki pembanding versi, catatan per versi, unduh dan pratinjau PDF lokal pada peramban yang mendukungnya. |
| F15 | Pengelolaan ukuran dan beberapa berkas per kiriman | Satu kiriman mendukung sampai tiga berkas dengan total 250 KB. Gambar bisa dikompresi. Pembacaan yang terputus sebelum selesai harus diulang. |
| F16 | Peninjau pengganti saat tidak tersedia | Peninjau sementara dibatasi versi dan tanggal. Tindakan menyimpan alasan dan memberi kabar kepada pihak terkait. Sesudah batas waktu berlaku peninjau asal. |
| F17 | Utas dan penanda pertanyaan terjawab | Catatan mendukung balasan, pertanyaan terjawab, keputusan, sebutan dan tautan langsung. |
| F18 | Pengaturan jenis kabar, jam tenang dan ringkasan | Pengaturan mencakup jenis kabar, jam tenang dan ringkasan per tugas per hari di aplikasi. Tidak ada pengiriman ringkasan email terjadwal. |
| F19 | Kontrol keterbacaan dalam aplikasi | Tersedia kontrol ukuran teks, kepadatan, pengurangan transparansi dan pemulihan tampilan awal. |
| F20 | Portofolio dan laporan perubahan dari rencana awal | Portofolio membandingkan pekerjaan dengan versi rencana yang dicatat pengelola. Perubahan dapat diekspor. Periode sebelum versi pertama tidak direka ulang. |
| F21 | Pintasan keyboard yang dapat ditemukan | Pintasan tersedia dari Pengaturan dan tombol ?. Gunakan Ctrl+K atau Cmd+K untuk pencarian. |
| F22 | Ringkasan penutupan dan evaluasi tim | Pengelola dapat menyimpan evaluasi dan memakai struktur hasil tinjauan sebagai templat baru tanpa membawa progres atau bukti lama. |

## Hasil pengujian lokal

Pemeriksaan 22 Desember 2026 menggunakan build produksi dan data contoh terpisah. Angka di bawah berlaku untuk versi yang diuji pada tanggal tersebut. Ulangi pemeriksaan untuk versi baru.

| Pemeriksaan | Hasil |
| --- | --- |
| TypeScript dan Vite | Build berhasil |
| Vitest | 100 dari 100 uji lulus pada 8 berkas |
| Server Node | 5 dari 5 uji lulus, termasuk pengalihan sementara dan koreksi persetujuan |
| Interaksi Chrome | 20 skenario utama dan 3 skenario lanjutan lulus. Termasuk pemeriksaan axe pada delapan halaman di kedua tema |
| Tata letak | 504 kombinasi rute, ukuran dan tema tanpa luapan horizontal atau kegagalan pemeriksaan rute |
| Sampel kontras | 4.592 sampel teks dari 120 kombinasi halaman, ukuran dan tema mencapai ambang yang diuji, 4,5 banding 1 untuk teks biasa dan 3 banding 1 untuk teks besar |
| Cetak laporan | Pratinjau proyek uji menghasilkan 2 halaman A4 berisi ringkasan proyek dan lampiran aktivitas tanpa menu navigasi |
| Ponsel mendatar | Pada 667 × 375, kolom judul tugas dan kartu risiko pertama terlihat utuh tanpa terhalang navigasi |

Alur prioritas yang diuji meliputi konfirmasi risiko berulang sampai kejadian ketiga, pemeriksaan versi bukti sesudah pergantian peninjau, pembuatan dan pemulihan ruang Usaha dan Organisasi, pengembalian fokus pencarian, serta pembukaan draf setelah berpindah tab.

## Pengujian yang dapat diulang

| Perintah | Lingkup |
| --- | --- |
| `npm run build` | Pemeriksaan TypeScript dan produksi berkas statis dengan Vite |
| `npm test -- --maxWorkers=1` | Aturan tugas dan risiko, peninjauan, alokasi, riwayat dan cadangan |
| `npm run test:server` | Sesi, undangan, pemulihan akun, delegasi dan koreksi persetujuan |
| `npm run test:e2e` | Alur beberapa peran, panel, pencarian, risiko berulang, panduan, cadangan, navigasi dan pemeriksaan axe |
| `npm run test:layout` | Lebar dan keadaan halaman pada rute, ukuran dan tema yang ditentukan skrip |
| `npm run test:contrast` | Sampel teks yang terlihat pada halaman, ukuran dan tema yang ditentukan skrip |

Untuk pengujian tata letak dan kontras, jalankan `npm run preview` di terminal terpisah setelah build. Alamat bawaan adalah `http://127.0.0.1:4173/`. Beri nilai `TEST_URL` bila alamat berbeda. Uji peramban memerlukan Chrome.

## Batas dan pemeriksaan lanjutan

- Versi statis menyimpan akun dan data kerja di peramban. Buat cadangan sebelum menghapus penyimpanan situs. Mode server privat perlu diaktifkan terpisah untuk bekerja lintas perangkat.
- Daftar penerima aktivitas lama memakai data yang masih tersedia. Notifikasi yang sudah berpindah sebelum pencatatan penerima dimulai tidak selalu bisa dipulihkan persis.
- Tautan penyelesaian tugas terkunci dapat membuka daftar pengelolaan proyek. Pemulihan proyek dan pengalihan penanggung jawab tetap berupa dua keputusan terpisah.
- Pengukuran kontras mengambil sampel teks tampak. Uji ini tidak mencakup setiap kombinasi latar, keadaan interaksi atau konten yang dibuat pengguna. Pemeriksaan aksesibilitas otomatis tidak menggantikan uji pembaca layar.
- Verifikasi peramban dilakukan di Chrome dengan ukuran layar simulasi. Validasi perangkat fisik, Safari, Firefox, email nyata dan studi pengguna belum dilakukan.
