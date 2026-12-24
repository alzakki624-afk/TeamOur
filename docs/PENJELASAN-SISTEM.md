# TeamOur | Penjelasan sistem

**Aplikasi Manajemen Proyek dan Kolaborasi Tim Cerdas Berbasis Verifikasi Bukti, Analisis Risiko, dan Keseimbangan Beban Kerja**

TeamOur dibaca **TIMUR**, singkatan dari *Teknologi Inovasi Mahasiswa Universitas Islam Negeri Sultan Syarif Kasim Riau*.

**AXIS 2026 · Frontend Development Competition · GALAKSI 2026**
**Kategori C · Collaborative Digital Enterprise Platform · Versi 1.0.0**

**[Vercel · Kerja tim](https://teamour.vercel.app/)** &nbsp; · &nbsp; **[GitHub Pages · Latihan lokal](https://alzakki624-afk.github.io/TeamOur/)**

[Panduan singkat juri](../README.md#5-alur-pengguna) · [Kode sumber](https://github.com/alzakki624-afk/TeamOur) · [Rilis v1.0.0](https://github.com/alzakki624-afk/TeamOur/releases/tag/v1.0.0)

**Tim TeamOur**<br>
Program Studi Sistem Informasi, Fakultas Sains dan Teknologi, Universitas Islam Negeri Sultan Syarif Kasim Riau

| Peran | Nama lengkap | NIM |
| --- | --- | --- |
| Ketua | Ahmad Alzakki | 12450310498 |
| Anggota | Shalya Rahma Azzahra | [Lihat README](../README.md#10-tim-pengembang) |
| Anggota | M. Fikri Abdillah Pratama | [Lihat README](../README.md#10-tim-pengembang) |

## Isi dokumen

**Untuk melihat fitur pembeda**, ikuti [simulasi giliran](#simulasi-giliran), [pemeriksaan revisi](#membaca-perubahan-bukti) dan [pemulihan perubahan bersama](#memulihkan-perubahan-bersama). Ketiganya dapat dicoba tanpa memasukkan kunci API.

[Masalah dan pengguna](#masalah-dan-pengguna) · [Proses kerja](#proses-kerja) · [Fitur utama](#fitur-utama) · [Keputusan bersama](#ketika-satu-keputusan-belum-cukup) · [Pemecahan masalah](#saat-pekerjaan-belum-bisa-dilanjutkan) · [Cara membaca angka](#cara-membaca-angka) · [30 alat kerja](#30-alat-kerja) · [Asisten dan pengetahuan tim](#asisten-dan-pengetahuan-tim) · [Desain layar](#desain-layar) · [Data dan hak akses](#data-dan-hak-akses) · [Arsitektur](#arsitektur) · [Pemasangan](#pemasangan) · [Pengujian](#pengujian) · [Manfaat dan batas penerapan](#manfaat-dan-batas-penerapan) · [Distribusi](#distribusi-dan-atribusi)

## Masalah dan pengguna

Panitia pameran ingin mencetak denah. Desainer sudah melaporkan progres 100%, tetapi koordinator masih menunggu koreksi letak pintu masuk. Jika percetakan memakai kiriman pertama, panitia harus mencetak ulang. Jika semua orang menunggu pesan baru di grup, jadwal pemasangan ikut mundur.

TeamOur mengaitkan tugas **Cetak denah** dengan hasil **Susun denah**. Koordinator melihat versi yang diperiksa, alasan revisi, dan siapa yang menunggu. Ketika versi terbaru disetujui, pelaksana berikutnya dapat mulai bekerja. Riwayat keputusan tetap melekat pada proyek.

| Pengguna | Pertanyaan sehari-hari | Keputusan yang dibantu |
| --- | --- | --- |
| Pemilik usaha | Bila pesanan bertambah, siapa masih punya waktu? | Periksa kapasitas lintas proyek sebelum mengubah penugasan. |
| Koordinator organisasi | Pekerjaan mana yang menahan persiapan acara? | Telusuri prasyarat, pemilik pekerjaan dan risiko yang perlu dibahas. |
| Kelompok pendidikan | Hasil siapa yang sudah diperiksa? | Cocokkan pelaksana, versi bukti, peninjau dan alasan keputusan. |
| Anggota tim umum | Apa yang dapat saya kerjakan sekarang? | Pisahkan pekerjaan siap mulai, terjadwal, tertahan dan perlu revisi. |

**Kesesuaian kategori.** Kategori C menempatkan pembagian tugas, pemantauan progres, dan ringkasan aktivitas sebagai satu proses. Keempat jenis ruang di atas menyesuaikan contoh dan pilihan awal. Semuanya memakai proses kolaborasi yang sama. Pengguna usaha dan organisasi dapat mendaftar tanpa identitas perguruan tinggi.

## Proses kerja

### Satu skenario dari ruang kosong

Gunakan **situs utama di Vercel**, data latihan dan dua alamat email yang belum terdaftar. Buka akun pemilik dan akun pelaksana pada dua perangkat atau dua profil peramban yang berbeda. Dua tab pada profil yang sama berbagi sesi.

1. **Pemilik** membuka **Daftar** saat pendaftaran dibuka. Isi nama, ruang **Panitia Pameran**, jenis **Organisasi**, jam kerja per minggu, email dan kata sandi sedikitnya 12 karakter. Pilih **Buat ruang kerja**. Buka **Profil saya → Verifikasi email** dan ikuti tautan yang diterima.
2. **Pemilik menambahkan Citra.** Buka **Ruang kerja → Tambah anggota**. Jika Citra sudah punya akun, pilih **Undang pengguna TeamOur** dan ketik emailnya. Jika belum, pilih **Daftarkan anggota baru** dan isi nama serta emailnya. Pilih peran **Anggota**, lalu **Lanjut ke undangan**. Pilih **Kirim undangan lewat email** setelah verifikasi email pemilik, atau **Buat tautan** dan bagikan secara pribadi.
3. **Citra bergabung.** Buka undangan di peramban kedua atau pilih **Gabung tim** dan tempel tautan. Pengguna baru memilih **Daftar dan bergabung** dengan sandi yang dibuat sendiri. Pengguna terdaftar memakai email terverifikasi dan sandi lama. Jika sudah masuk, buka **Akun saya → Ruang & undangan**, periksa nama pemilik serta peran, lalu pilih **Terima undangan**. Undangan berlaku sekali selama 24 jam. Tidak ada ruang tambahan yang dibuat saat bergabung.

### Satu akun di beberapa tim

Di Vercel, masuk biasa membuka ruang utama. Buka **Ruang & undangan** melalui foto akun atau halaman **Ruang kerja**. Pilih ruang lain untuk berpindah tanpa keluar. Simpan perubahan terlebih dahulu. Setiap ruang memiliki peran, anggota dan proyek masing-masing. Gunakan ruang utama untuk mengganti email. Bila email belum terverifikasi, buka **Profil saya** sebelum menghubungkan akun ke ruang kedua.

Setiap anggota aktif dapat memilih **Proyek → Buat proyek**, menentukan rekan satu ruang, lalu mengelola proyek yang dibuatnya. Dari **Beban tim**, buka profil rekan aktif lalu pilih **Buat proyek bersama**. Keanggotaan proyek lain tetap mengikuti izin masing-masing. Pemilik dapat menyertakan calon anggota dalam proyek. Orang itu baru dapat masuk setelah mengaktifkan akun.

Untuk membuat tim lain, pilih **Ruang & undangan → Buat ruang kerja** saat pendaftaran ruang dibuka. Pilih nama dan jenis ruang, lalu **Buat dan buka ruang**. Di ruang baru pengguna menjadi pemilik dan dapat mengundang orang baru. Proyek lama tetap berada di ruang semula. Hanya pemilik ruang bersangkutan yang bisa mengundang orang dari luar.

### Membagi pekerjaan di Panitia Pameran

| Langkah | Tindakan | Yang perlu terlihat |
| --- | --- | --- |
| 1. Periksa tim | Sebagai pemilik, buka **Ruang kerja** dan pastikan akun Citra sudah aktif. | Kedua akun berada di ruang **Panitia Pameran**. |
| 2. Bagikan proyek | Di **Proyek**, pilih **Buat proyek**, isi **Pameran Kampus**, atur status **Aktif**, pilih tanggal mulai hari ini dan tenggat pekan depan. Di **Tim**, sertakan pemilik dan Citra lalu pilih **Simpan proyek**. | Citra dapat membuka proyek dari akunnya. |
| 3. Bagi tugas | Buka **Papan → Buat tugas**. Isi **Susun denah**, pelaksana Citra, peninjau pemilik, mulai hari ini, estimasi dua jam. Aktifkan **Wajib bukti** dan pilih tenggat dalam rentang proyek. | Tugas muncul di papan dan daftar kerja Citra. |
| 4. Tentukan urutan | Buat **Cetak denah** dengan tenggat lebih akhir. Di **Induk dan prasyarat**, pilih **Susun denah** sebagai ketergantungan. | Tugas kedua menampilkan **Menunggu Susun denah**. |
| 5. Catat kendala | Dari akun Citra, buka **Susun denah → Laporkan hambatan**. Isi “Ukuran aula belum tersedia” dan simpan. Lihat dampaknya di **Pusat analisis**. Setelah ukuran tersedia, pilih **Selesaikan hambatan**. | Status hambatan berubah. Tugas kedua masih menunggu hasil yang disetujui. |
| 6. Kirim versi pertama | Sebagai Citra, pilih proyek di **Tugas saya**. Jika statusnya **Belum mulai**, pilih **Mulai tugas**. Buka **Kirim bukti**, centang syarat jika ada, isi deskripsi dan lampirkan denah atau tautan HTTPS yang dapat dibuka peninjau. | Kiriman masuk ke antrean peninjau dan tugas berstatus **Ditinjau**. |
| 7. Minta perbaikan | Dari akun pemilik, buka **Bukti → Menunggu** dan pilih kiriman. Pilih **Minta revisi**, tulis “Tandai pintu masuk di sisi utara” dan pilih **Kirim revisi**. | Citra melihat alasan revisi pada tugasnya. |
| 8. Putuskan | Sebagai Citra, pilih **Kirim ulang bukti** dengan hasil baru. Sebagai peninjau, periksa kedua versi lalu pilih **Setujui bukti → Konfirmasi persetujuan**. | **Susun denah** menjadi **Terverifikasi**. Ketergantungan pada tugas kedua terpenuhi. |
| 9. Buktikan hasil | Buka **Beranda**, **Aktivitas** dan **Laporan** pada proyek yang sama. Muat ulang halaman. | Jika kedua tugas utama tadi satu-satunya tugas dan hanya tugas pertama disetujui, progres terverifikasi 50%. Riwayat tetap bisa dibaca. |

Di ponsel, buka **Lainnya** di kanan atas untuk menemukan menu yang tidak berada di bilah bawah. Jika hanya bekerja sendiri, buat tugas tanpa kewajiban bukti dan gunakan tinjauan mandiri yang tersedia.

**Latihan lokal tanpa undangan.** Buka **GitHub Pages**, pilih **Daftar**, isi data pemilik dan pilih **Buat akun dan masuk**. Tambahkan Citra melalui **Ruang kerja → Tambah anggota lokal**. Ikuti tabel di atas mulai langkah 2 dan beralih profil melalui **Akun saya**. Kedua profil berbagi satu akun lokal. Untuk menguji akses terpisah, gunakan dua akun di Vercel.

### Alur keputusan untuk tugas wajib bukti

```mermaid
flowchart TD
    A[Pelaksana membuka tugas] --> B{Prasyarat terpenuhi?}
    B -->|Belum| C[Periksa tugas yang ditunggu]
    C --> B
    B -->|Ya| D[Kerjakan dan catat progres]
    D --> E{Ada hambatan?}
    E -->|Ya| F[Catat kendala dan selesaikan hambatan]
    F --> D
    E -->|Tidak| G[Kirim bukti beserta deskripsi]
    G --> H{Keputusan peninjau}
    H -->|Minta revisi| I[Catat alasan dan kirim versi baru]
    I --> H
    H -->|Setujui| J[Hasil terverifikasi]
    J --> K[Periksa tugas berikutnya dan laporan]
```

Persetujuan memenuhi satu prasyarat. Tanggal mulai, prasyarat lain, dan status proyek tetap berlaku. Peninjau dapat menunda keputusan selama hasil masih perlu diperiksa.

## Fitur utama

### Dari bukti ke keputusan

1. **Sebelum kirim.** Pelaksana membuka **Tugas saya → Kirim bukti**. Indikator menghitung kelengkapan deskripsi, berkas atau tautan, dan syarat jika ada. Saat semua tersedia, muncul **Siap dikirim**. Pemeriksaan ini membantu kelengkapan. Peninjau tetap perlu membuka hasil dan menilai isinya.
2. **Sesudah revisi.** Pelaksana membaca alasan revisi pada formulir yang sama. Jika tautan tidak berubah, periksa apakah versi terbaru sudah tersimpan dan dapat diakses peninjau. Dokumen bersama boleh memakai tautan yang sama. Pengiriman baru memperoleh nomor versi sendiri.
3. **Sebelum menyetujui.** Buka **Bukti → Menunggu**. Periksa tiap kriteria lalu pilih **Setujui bukti**. Pratinjau menampilkan judul, versi, perubahan progres, nama pelaksana berikutnya dan penyebab tugas masih tertahan. Jika daftar panjang, buka **Lihat tugas lainnya**. Pilih **Batal** bila perlu memeriksa ulang. Persetujuan baru tersimpan setelah **Konfirmasi persetujuan**.
4. **Sesudah keputusan.** Lihat **Beranda** dan **Aktivitas**. Tugas yang persyaratannya sudah lengkap dapat dimulai sesuai jadwal. Persetujuan subtugas dapat memenuhi syarat induk, sedangkan persentase proyek baru bertambah ketika tugas utama terverifikasi.

### Ketika satu keputusan belum cukup

Contoh ini memperluas skenario dua tugas di atas. Mulai proyek aktif dengan **tiga tugas utama** yang dijadwalkan mulai hari ini. Jadikan **Susun denah** dan **Setujui anggaran** sebagai dua prasyarat **Cetak denah**. Wajibkan bukti untuk keduanya. Pastikan tugas cetak belum terhambat oleh hal lain.

| Keadaan | Yang dilihat peninjau | Tindakan |
| --- | --- | --- |
| Kedua hasil sudah dikirim dan menunggu tinjauan | **Laporan → Ringkasan → Waktu tinjauan → Menunggu beberapa keputusan** menampilkan Cetak denah dengan kedua bukti dan peninjaunya. Progres 0%. | Buka masing-masing bukti dari kelompoknya. |
| Baru denah yang disetujui | Progres 33%. Cetak denah masih menunggu satu syarat. | Periksa anggaran. Jika ada kesalahan, minta revisi dan jelaskan angka yang harus diperbaiki. |
| Kedua hasil sudah disetujui | Progres 67%. Jika tidak ada kendala baru, petugas cetak bisa mulai. | Pastikan pelaksana dapat membuka versi yang disetujui. |
| Hasil cetak sudah terverifikasi | Tiga dari tiga tugas utama terverifikasi, progres 100%. | Bandingkan dengan rencana dan siapkan serah terima. |

Kelompok ini hanya muncul bila semua syarat yang belum terpenuhi sedang menunggu tinjauan versi terbaru dan pekerjaan dapat dilanjutkan hari ini setelah disetujui. Subtugas yang juga dipilih sebagai prasyarat dihitung satu kali. Tim tetap menilai setiap bukti secara terpisah. Antrean mendahulukan kiriman lewat tenggat, kemudian jumlah tugas yang bisa langsung dimulai, lalu lama menunggu.

### Simulasi giliran

Koordinator memiliki waktu untuk meninjau dua kiriman. Memilih dua bukti terlama belum tentu membantu petugas yang menunggu. Satu tugas dapat memerlukan dua persetujuan sekaligus, sedangkan satu bukti lain dapat menentukan nasib beberapa tugas.

1. Buka **Laporan → Ringkasan → Waktu tinjauan** saat bukti masih menunggu. **Simulasi giliran** muncul jika ada tugas yang bisa dilanjutkan hari ini setelah seluruh bukti terkait disetujui.
2. Pilih **Tenggat** untuk mendahulukan tugas yang sudah terlambat atau jatuh tempo hari ini. Pilih **Jumlah tugas** untuk membuka sebanyak mungkin pekerjaan. Jika hanya ada satu kiriman, hasil langsung ditampilkan.
3. Bandingkan batas satu, dua dan tiga bukti sesuai jumlah kiriman. Batas berlaku untuk seluruh tim. Satu bukti berarti satu keputusan, berapa pun lamanya pemeriksaan.
4. Baca nama peninjau dan daftar tugas lanjutan. Jika jadwal pelaksana penuh, buka **Beban tim** untuk menilai pembagian kerja. Tugas yang lolos prasyarat masih bisa menunggu orang yang mengerjakannya.
5. Pilih **Uji alternatif** pada bukti yang mungkin perlu perbaikan. Perhitungan diulang tanpa bukti itu. **Sertakan kembali** mengembalikan skenario awal. Tidak ada status, notifikasi atau penugasan yang berubah.
6. Gunakan **Buka versi ini** untuk memeriksa berkas. Keputusan tetap dibuat satu per satu dengan izin peninjau yang sesuai.

**Contoh saat prioritas berbeda**
Anggap ketiga pekerjaan berikut sudah memasuki jadwal, tanpa hambatan lain. Mencetak denah harus selesai hari ini. Dua pekerjaan lain masih memiliki waktu tiga hari.

| Pekerjaan lanjutan | Bukti yang menunggu | Jika hanya satu bukti diperiksa |
| --- | --- | --- |
| Cetak denah | Denah dan anggaran | Tetap menunggu satu syarat. |
| Pesan kertas | Penawaran harga | Bisa dilanjutkan jika penawaran diterima. |
| Siapkan faktur | Penawaran harga | Bisa dilanjutkan dengan keputusan yang sama. |

Dengan batas dua pemeriksaan, **Tenggat** memilih denah dan anggaran. Hasilnya satu tugas mendesak siap. **Jumlah tugas** memilih penawaran saja. Dua pekerjaan terbuka dan keputusan kedua belum cukup untuk membuka tugas cetak. Dengan tiga persetujuan, ketiga pekerjaan bisa dilanjutkan. Ketika anggaran perlu revisi, penawaran masih membuka dua tugas lain.

**Cara menghitung.** Setiap pekerjaan memiliki satu himpunan syarat yang belum selesai. Prasyarat dan subtugas yang sama hanya dihitung sekali. Perhitungan mengambil versi terbaru yang menunggu pada proyek terpilih, lalu memeriksa gabungan syarat untuk tiap batas. Pekerjaan yang belum masuk jadwal, terhambat, sedang ditinjau, atau terverifikasi tidak masuk hasil. Jika sebuah tugas memerlukan empat persetujuan, tiga bukti tidak akan dihitung cukup.

Jika nilai prioritas sama, ukuran lainnya menjadi pembanding. Setelah itu TeamOur memilih jumlah persetujuan lebih sedikit, kemudian urutan antrean. Hasil tiap batas berdiri sendiri. Dua bukti terbaik bisa berbeda dari pilihan terbaik untuk satu bukti. Durasi peninjauan dan mutu bukti tidak diprediksi. Beban hari ini menggunakan jam terjadwal berikut penyesuaian hari libur dan ketersediaan, tanpa menambahkan lagi jam tugas yang sudah masuk jadwal.

### Membaca perubahan bukti

Buka kiriman yang dikirim ulang setelah **Perlu revisi**. Di **Perubahan sejak versi**, peninjau melihat catatan versi sebelumnya, perubahan deskripsi, syarat baru atau yang dilepas, dan syarat terdahulu yang belum lolos dan masih berlaku. Cocokkan dengan hasil, kemudian isi lagi acuan per syarat. Persetujuan lama tidak dicentang otomatis.

| Yang muncul | Arti dan tindakan |
| --- | --- |
| Nama baru, isi sama | Data berkas yang tersimpan sama walaupun namanya diganti. Buka dokumen untuk memastikan versi benar. |
| Isi berkas berubah | Data lampiran dengan nama yang sama berbeda. Periksa apakah perubahan menjawab alasan revisi. |
| Lampiran baru atau dihapus | Cocokkan kembali kelengkapan. Mengubah urutan saja tidak menambah jumlah perubahan. |
| Tautan sama | TeamOur membandingkan alamat. Isi Drive dan situs luar bisa berubah di alamat yang sama. Periksa versi dan izin akses secara langsung. |

Gunakan **Bandingkan versi** bila pembanding yang diperlukan lebih lama. Daftar perubahan tidak mengukur mutu pekerjaan, mengakses situs pihak ketiga, atau memutuskan hasil.

### Saat pekerjaan belum bisa dilanjutkan

| Gejala | Hal yang perlu diperiksa | Langkah berikutnya |
| --- | --- | --- |
| Layar berhenti di Membuka TeamOur | Koneksi terputus atau berkas aplikasi belum termuat saat pembaruan. | Setelah tujuh detik, pilih **Coba lagi**. Halaman akan dimuat ulang pada alamat yang sama. Jika JavaScript dinonaktifkan, aktifkan lebih dahulu. |
| Proyek rekan tidak terlihat | Ruang aktif, akun, keanggotaan proyek dan filter arsip. | Pilih ruang yang sesuai di **Akun saya → Ruang & undangan**. Minta pengelola mengecek daftar tim proyek. |
| Kiriman berubah saat sedang diperiksa | Versi yang dibuka mungkin sudah diganti atau diputuskan rekan lain. | Muat data terbaru dan periksa status versi terakhir sebelum mengulang tindakan. |
| Bukti disetujui tetapi tugas berikutnya masih tertahan | Periksa tanggal mulai, prasyarat lain, subtugas, status proyek dan hambatan yang dilaporkan. | Buka tugas terkait lalu telusuri **Risiko**. Tuntaskan penyebab yang masih aktif. |
| Penerima tugas atau pemilik baru tidak dapat dipilih | Pastikan akun aktif dan masih tergabung dalam ruang. | Pemilik memeriksa akses anggota. Pulihkan akses hanya bila sesuai kewenangan, lalu ulangi penugasan. |
| Perubahan tim belum terlihat di perangkat lain | Periksa koneksi, alamat situs dan ruang kerja. Dua situs menggunakan penyimpanan terpisah. | Di Vercel, ikuti pemberitahuan sinkronisasi sebelum mengulang perubahan. Di GitHub Pages, buat cadangan lokal sebelum berpindah perangkat. |
| Nilai progres berbeda dari perkiraan pelaksana | Lihat jumlah tugas utama dan status verifikasi, termasuk alasan revisi. | Buka **Laporan → Ringkasan → Waktu tinjauan** untuk melihat kiriman yang belum mendapat keputusan. |

### Menemukan pekerjaan dan mengelola tim

| Menu | Cara memakai | Hasil |
| --- | --- | --- |
| Beranda | Pilih proyek pada bilah atas. Di **Tindakan**, saring pekerjaan atau pilih semua proyek. | Buka langsung tugas yang mendesak, hambatan atau kiriman yang memerlukan keputusan. |
| Ringkasan dan Aktivitas | Ganti rentang grafik menjadi 7, 14 atau 30 hari. Telusuri tanggal dengan panah. | Bandingkan perkembangan rencana dengan kegiatan pada hari yang dipilih. |
| Pencarian | Tekan `Ctrl+K` atau `⌘+K`. Cari nama, judul, komentar, risiko atau bukti. Simpan filter yang berulang. | Pilih hasil untuk melihat rincian dan kembali ke pencarian dengan `Esc`. |
| Notifikasi | Tekan ikon lonceng. Periksa kabar yang belum dibaca dan buka pekerjaan terkait. | Tim dapat menindaklanjuti kabar dari panel tanpa meninggalkan konteks halaman. |
| Ruang kerja | Tambahkan anggota, tentukan peran, divisi, keterampilan, jam tersedia dan fungsi dalam proyek. | Pengelola dapat menilai kecocokan calon pelaksana. Hak akses ditentukan oleh peran dan keanggotaan proyek. |
| Profil saya | Pilih **Edit profil** untuk mengganti nama tampilan, foto, deskripsi dan keterampilan. Periksa keamanan akun. | Identitas yang terlihat oleh rekan diperbarui. Perubahan alamat email pada layanan bersama memerlukan konfirmasi. |
| Pengaturan | Sesuaikan tampilan, notifikasi, draf, data dan cadangan. | Setiap pengguna dapat mengatur cara bekerja tanpa mengubah preferensi seluruh tim. |

### Mengatur proyek, tugas dan hasil

- **Proyek.** Cari proyek, saring status, tetapkan pengelola, anggota, tanggal, prioritas, dan tahapan. Saat proyek ditunda, pekerjaan di dalamnya hanya bisa dibaca. Lanjutkan dengan mengaktifkan proyek kembali.
- **Papan.** Atur pekerjaan melalui kolom status. Seret kartu atau gunakan **Pindahkan**. Filter tersimpan membantu pengguna kembali ke pilihan sebelumnya. Untuk mengubah beberapa pelaksana atau prioritas, periksa pratinjau dan alasan tugas yang dilewati.
- **Tugas saya.** Buka pekerjaan sendiri, ubah progres, catat kendala atau gunakan **Mulai lebih awal** bila tersedia. Tugas bisa memiliki subtugas, prasyarat dan kriteria penerimaan. Sistem menolak ketergantungan yang membentuk lingkaran.
- **Pengulangan.** Buat tugas mingguan atau bulanan, tentukan tanggal akhir dan kecualikan tanggal tertentu. Setiap kejadian menjadi tugas tersendiri. Tugas yang dibatalkan dapat dicari melalui **Tugas dibatalkan**.
- **Diskusi.** Kaitkan pertanyaan, sebutan anggota, jawaban dan keputusan dengan tugas terkait. Tandai pertanyaan yang sudah mendapat jawaban. Gunakan tautan komentar saat merujuk keputusan yang sama.
- **Bukti.** Peninjau dapat membandingkan versi, membaca catatan tiap versi, meminta revisi dengan alasan, atau mengonfirmasi persetujuan. Bila pemeriksa berhalangan, alihkan tinjauan satu versi atau ganti peninjau sesuai izin.
- **Koreksi persetujuan.** Jika masih diizinkan, peninjau yang menyetujui versi terakhir dapat mengoreksi keputusan dengan alasan. Pekerjaan terkait yang sudah dimulai dapat mengunci koreksi. Keputusan awal tetap tercatat.

### Menangani keterlambatan

| Saat tim menghadapi | Buka | Tindakan yang tersedia |
| --- | --- | --- |
| Banyak tugas menunggu satu hasil | **Beranda → Lihat dampak → Pusat analisis** | Telusuri urutan prasyarat, tugas yang ikut tertahan dan cabang lain yang masih harus selesai. |
| Jam kerja seorang anggota melampaui kapasitas | **Beban tim → Simulasi alih tugas** | Bandingkan beban per pekan sebelum memindahkan pekerjaan. Periksa tugas dari proyek lain, jadwal khusus, dan hari tidak tersedia. |
| Risiko membutuhkan keputusan | **Risiko** | Periksa asal risiko, konfirmasikan, jadwalkan tinjauan atau minta saran pemulihan. Bandingkan pelaksana, tenggat dan sisa kapasitas. |
| Usulan serupa dengan tugas yang sudah ada | **Risiko → Minta saran pemulihan** | Tinjau dan ubah usulan. Jika ditemukan kemiripan, pilih apakah akan menautkan tugas lama atau membuat pekerjaan tersendiri. |
| Tugas pemulihan selesai tetapi masalah tetap muncul | **Risiko → Riwayat** | Periksa kembali penyebab. Risiko berakhir ketika pemicunya hilang. Jika muncul kembali, periksa kejadian baru. |

Pemeriksaan mencakup ketergantungan, tenggat, beban kerja, aktivitas, bukti, penugasan dan hambatan. Setiap temuan perlu diperiksa bersama orang yang memahami kondisi lapangan.

### Menutup dan meneruskan pekerjaan

1. **Rencana awal dan versi.** Di **Laporan**, simpan rencana beserta alasannya. Saat jadwal atau lingkup berubah, catat versi agar perbedaan bisa diperiksa.
2. **Portofolio dan riwayat.** Bandingkan proyek yang dapat diakses. Unduh perubahan atau aktivitas dalam CSV. Untuk laporan proyek, pilih **Cetak PDF** lalu gunakan dialog cetak peramban.
3. **Evaluasi proyek.** Masukkan bobot hasil dan jam aktual. Bandingkan waktu pemeriksaan menurut jenis bukti, simulasikan tambahan hari, dan bandingkan kondisi setelah tindakan dengan titik awal. Periksa perubahan cakupan sebelum menafsirkan hasil.
4. **Rapat dan pergantian giliran.** Salin ringkasan tenggat, penanggung jawab dan keputusan terakhir. Untuk serah terima hasil, pilih keluaran yang disetujui dan unduh dokumen HTML. Uji izin setiap tautan sebagai penerima.
5. **Penutupan.** Verifikasi pekerjaan sebelum memilih status **Selesai**. Simpan evaluasi, pelajaran dan tindak lanjut. Jadikan struktur yang sudah ditinjau sebagai templat untuk proyek berikutnya. Progres, komentar dan bukti lama tetap ada pada proyek asal. Arsip dapat dipulihkan melalui filter **Diarsipkan**.

## Cara membaca angka

| Indikator | Dasar perhitungan | Contoh |
| --- | --- | --- |
| Progres terverifikasi | Tugas utama terverifikasi dibagi seluruh tugas utama. Induk dihitung satu kali. | Tiga dari dua belas tugas menghasilkan 25%. Persetujuan satu tugas lagi menghasilkan 33% setelah pembulatan. |
| Target hari ini | Bagian tugas utama yang dijadwalkan jatuh tempo sampai hari ini. | Jika tiga dari dua belas tugas sudah jatuh tempo, target hari ini 25%. Periksa tugas mana yang benar-benar selesai tepat waktu. |
| Estimasi | Jam induk ditambah jam subtugas. Isi jam induk hanya untuk pekerjaan di luar subtugas. | Dua jam koordinasi dan tiga jam pengerjaan menghasilkan lima jam. |
| Beban | Sisa jam kerja yang diperhitungkan pada periode pilihan dibagi kapasitas yang tersedia. | Kebutuhan 15 jam pada kapasitas 12 jam berarti 125% atau kurang tiga jam. |
| Dampak | Tugas aktif yang menunggu langsung atau melalui rangkaian prasyarat, dihitung sekali per tugas. | Jika dua jalur berakhir di tugas cetak yang sama, tugas cetak dihitung sekali. |
| Kesehatan proyek | Pencapaian target 30%, tenggat 25%, beban 20%, bukti 15%, aktivitas 10%. Bobot tanpa data dikeluarkan dari pembagi. | Skor 70 dari 100 tidak berarti 70% tugas telah disetujui. Buka rincian faktor untuk mencari penyebabnya. |
| Hasil berbobot | Bobot tugas utama terverifikasi dibanding total bobot setelah semua tugas utama diberi nilai. | Dua tugas berbobot tiga dan satu. Jika tugas pertama selesai, hasil berbobot 75% dan progres berdasarkan jumlah tugas 50%. |

Rujukan implementasi tersedia di [mesin analisis](../src/insights/engine.ts), [aturan alur kerja](../src/work/workflow.ts) dan [model data](../src/model.ts).

## 30 alat kerja

Buka **Proyek → Alat kerja**, pilih proyek yang belum diarsipkan, lalu pilih **Alat → Kebutuhan → Semua**. Ketik nama alat untuk mencarinya. Pengelola mengisi data awal, membaca hasil lalu menyimpan catatan. Anggota yang berhak dapat menanggapi dari **Catatan**. Bila syarat terpenuhi, pilih **Buat tugas lanjutan** untuk menugaskan tindakan beserta tenggatnya.

Misalnya, panitia perlu membeli kertas untuk pendaftaran dan perlengkapan. Catat dua kebutuhan dengan satuan yang sama di **Daftar belanja lintas kegiatan**. Catat jumlah yang benar-benar dibeli. Jika masih kurang, buat tugas untuk sisa pembelian. Tim dapat menelusuri alasan tugas itu dari catatan awal. Pembelian dan pembayaran tetap dilakukan di luar aplikasi.

### Usaha

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 1 | Perubahan pesanan | Bandingkan biaya dan waktu kirim sebelum menyetujui tambahan. |
| 2 | Produksi gabungan | Gabungkan pesanan berbahan sama dan hitung sisa lembar. |
| 3 | Cadangan bahan | Uji kebutuhan per porsi terhadap stok dan alokasi pesanan lain. |
| 4 | Jejak kelompok produksi | Temukan pesanan yang menggunakan bahan dari kelompok yang sama. |
| 5 | Tindak lanjut garansi | Hubungkan keluhan berulang dengan servis dan komponen awal. |
| 6 | Daftar tunggu sukarela | Tawarkan jadwal yang kosong tanpa menggeser jadwal awal. |

### Organisasi

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 7 | Syarat kegiatan dimulai | Tentukan kebutuhan minimum sebelum membiayai acara. |
| 8 | Susunan acara langsung | Atur ulang jadwal ketika sesi terlambat dan waktu tutup tetap. |
| 9 | Dana sesuai tujuan | Bagi nilai kuitansi dengan mematuhi batas masing-masing sumber dana. |
| 10 | Pinjam antarunit | Bandingkan reservasi barang, kondisi kembali dan ongkos sewa. |
| 11 | Anggaran partisipatif | Bandingkan paket pilihan anggota di bawah pagu yang sama. |

### Pendidikan

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 12 | Pasangan belajar | Cari pertukaran keterampilan dua arah dengan persetujuan peserta. |
| 13 | Uji ulang mandiri | Bandingkan dua hasil tanpa menampilkan nilai awal sebelum pengujian. |
| 14 | Peta kompetensi kelas | Temukan keterampilan yang perlu dilatih lagi dengan membedakan data kosong. |
| 15 | Pertukaran kritik antarkelas | Tukar masukan tanpa nama dan hubungkan saran ke revisi. |
| 16 | Sidang keputusan | Uji pemahaman anggota atas konsekuensi pilihan kelompok. |

### Mutu dan beban

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 17 | Kalibrasi peninjau | Bandingkan penilaian terpisah sebelum menyusun acuan bersama. |
| 18 | Pemeriksaan sampel bertingkat | Ambil sampel tambahan per kelompok setelah pemeriksaan wajib. |
| 19 | Pemeriksaan lintas tahap | Pastikan hasil awal bisa dipakai tim berikutnya sebelum produksi besar. |
| 20 | Klinik revisi | Buka sesi latihan untuk alasan revisi yang berulang. |
| 21 | Batas pekerjaan masuk | Batasi antrean pemeriksaan berdasarkan kapasitas dan tugas proyek. |

### Layanan

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 22 | Pemesanan ruang mandiri | Cocokkan kapasitas, fasilitas dan waktu yang tersedia. |
| 23 | Permintaan terpandu | Arahkan pemohon ke unit yang sesuai dengan tujuan layanan. |
| 24 | Tiket perkembangan pribadi | Periksa perkembangan permintaan sendiri melalui akun anggota. |
| 25 | Peta kebutuhan bersama | Gabungkan laporan tentang fasilitas yang sama untuk satu kunjungan. |

### Umum

| No. | Alat | Kegunaan dalam proyek |
| --- | --- | --- |
| 26 | Rencana sekali jalan | Bandingkan urutan kunjungan dengan batas jam buka. |
| 27 | Daftar belanja lintas kegiatan | Gabungkan bahan sejenis dan bagi pembelian ke kegiatan awal. |
| 28 | Uji perkiraan bersama | Uji prediksi jumlah peserta tanpa membuat peringkat anggota. |
| 29 | Manfaat setelah proyek | Bandingkan pengukuran sebelum dan sesudah perubahan layanan. |
| 30 | Batas percobaan | Tetapkan syarat keberhasilan dan batas jam sebelum mencoba layanan. |

## Asisten dan pengetahuan tim

Buka **AI** pada bilah atas. Ketik pertanyaan, pilih bantuan yang diperlukan, lalu putuskan apakah hasilnya cocok dengan keadaan tim.

| Kebutuhan | Pilihan | Lingkup |
| --- | --- | --- |
| Memahami penggunaan fitur | **Smart Knowledge → Panduan** | Cari langkah yang tersedia untuk peran aktif. Coba “Bagaimana cara memulai proyek pertama?” |
| Menemukan masalah proyek | **Smart Knowledge → Proyek** | Periksa hambatan, beban, kelengkapan data dan sumber hitungan pada proyek yang dapat diakses. Coba “Cek semua proyek”. |
| Memeriksa aplikasi | **Smart Knowledge → Sistem** | Periksa indikator yang tersedia pada perangkat dan layanan yang terhubung. Pemeriksaan ini terbatas pada data yang dapat dibaca aplikasi. |
| Menyepakati prosedur | SOP dan singkatan proyek | Simpan versi prosedur, pemilik, hak baca dan masa berlakunya. Periksa kembali acuan jika sudah kedaluwarsa. |
| Menjalankan tindak lanjut | Saran tindakan | Baca halaman tujuan, isi draf dan perubahan yang ditawarkan. Beri izin atau batalkan. Penetapan keputusan tetap mengikuti hak akses pengguna. |
| Bertanya tanpa mengirim isi percakapan ke penyedia | **Lokal** | Gunakan aturan analisis dan panduan yang tersedia di perangkat. Lampiran percakapan memerlukan layanan daring. |
| Membahas dokumen atau tangkapan layar | Percakapan daring | Lampirkan hingga tiga berkas, termasuk gambar, teks, PDF atau DOCX. Periksa pratinjau. Untuk dokumen hasil pindai, gunakan gambar yang jelas bila teks tidak terbaca. |
| Melanjutkan percakapan | **Riwayat** | Hingga 30 obrolan per akun dan ruang disimpan di peramban. Riwayat menyimpan teks dan nama lampiran. Berkas mentah perlu dipilih ulang. Hapus riwayat melalui panel jika memakai perangkat bersama. |

Dalam mode daring, pertanyaan, lampiran dan konteks yang dipilih dapat diteruskan ke Dattio. **Statistik proyek** menyertakan hitungan tugas per status. Periksa izin dokumen sebelum mengirim. Jangan menyertakan kata sandi atau data pribadi yang tidak diperlukan. Ketersediaan model mengikuti katalog penyedia. Periksa hasil asisten terhadap bukti asli sebelum menjadikannya dasar keputusan.

## Desain layar

| Desktop | Ponsel |
| --- | --- |
| ![Ilustrasi papan tugas dengan kolom status pada desktop](../public/board-clear.webp) | <img src="../public/board-tinted-phone.webp" alt="Ilustrasi papan tugas di ponsel dalam tampilan Tinted" width="180"> |

*Ilustrasi antarmuka menggunakan data contoh. Ruang kerja baru dimulai kosong.*

| Keputusan desain | Kebutuhan pengguna | Penerapan |
| --- | --- | --- |
| Pertahankan lokasi navigasi | Pengguna perlu berpindah tugas tanpa mencari menu dari awal. | Di desktop, menu samping dan bilah atas mengapit area kerja. Konten panjang digulir di dalam area kerja. |
| Utamakan aksi yang sering digunakan | Pengguna ponsel membutuhkan akses cepat dengan satu tangan. | Beranda, Proyek dan pintasan ketiga berada di bawah. Pencarian terpisah. **Lainnya** membuka daftar menu lengkap. |
| Pertahankan konteks saat mengedit | Pelaksana perlu mengecek tugas sebelum mengirim hasil. | Rincian, formulir, notifikasi dan asisten muncul dalam panel samping atau panel bawah sesuai ukuran layar. |
| Bedakan status dengan beberapa petunjuk | Pengguna perlu mengetahui apakah harus beraksi atau menunggu orang lain. | Label, ikon dan warna membedakan status. Alasan revisi terlihat pada pekerjaan yang harus diperbaiki. |
| Sediakan alternatif gerakan | Sebagian pengguna memakai papan ketik atau kesulitan menyeret kartu. | Gunakan **Pindahkan**, `Tab`, `Shift+Tab`, `Enter` dan `Esc`. Pencarian mendukung `Ctrl+K` atau `⌘+K`. |

**Tampilan adaptif** menyediakan Clear, Tinted dan penyesuaian otomatis. Atur ukuran 80%, 90%, 100% atau 110%, jenis huruf, jarak, pencahayaan, transparansi, kontras dan blur. Pengguna yang mudah terganggu dapat mengurangi gerak dan transparansi. Inter dan Plus Jakarta Sans disertakan. Helvetica, Aptos dan Aptos Display mengikuti ketersediaan pada perangkat.

Di desktop, atur sisi kiri atau kanan dan tampilan ikon beserta label. Di ponsel, pilih menu dari bawah atau salah satu sisi. Preferensi dapat berbeda per akun. Aktifkan **Sinkronkan tampilan antarperangkat** pada perangkat yang ingin dihubungkan melalui layanan tim.

## Data dan hak akses

### Tanggung jawab

| Peran | Wewenang | Batas |
| --- | --- | --- |
| Pemilik ruang | Menata ruang, anggota, peran, ketersediaan dan proyek. | Wewenang berlaku pada ruang miliknya. |
| Pengelola proyek | Menyusun pekerjaan, membagi tugas, meninjau risiko dan mencatat keputusan pada proyek yang dikelolanya. | Keanggotaan dan pembatasan per proyek tetap berlaku. |
| Anggota | Membuat dan memimpin proyek sendiri, mengakses proyek yang diikuti, memperbarui tugas sendiri dan mengirim hasil. | Tidak otomatis memperoleh hak mengelola anggota atau proyek lain. |
| Peninjau tugas | Menilai kiriman tertentu, menyetujui atau meminta perbaikan. | Penugasan tinjauan berlaku untuk tugas atau versi terkait. |
| Operator ruang | Membuka **Pengaturan → Data → Kelola akses tim**, menjawab laporan anggota serta menangguhkan atau memulihkan akses anggota. | Pada Vercel, pemilik aktif dengan email terverifikasi bertugas di ruang miliknya. Pada server mandiri, pengelola menetapkan akun operator. |
| Admin situs di Vercel | Memeriksa pemakaian layanan, menjeda pendaftaran ruang, mengelola akses akun dan menjawab laporan situs. | Hanya [satu akun aktif terverifikasi yang ditunjuk](#admin-situs-di-vercel). Peran ini tidak memberi akses ke proyek, percakapan pribadi atau kredensial. |

### Berbagi proyek dan mengelola akses

- **Bergabung.** Gunakan [undangan pemilik](#satu-skenario-dari-ruang-kosong). Satu alamat email hanya dapat aktif di satu ruang per basis data. Untuk membuka ruang yang sama di perangkat lain, pilih **Masuk** dengan akun yang sudah aktif.
- **Akses proyek.** Setelah aktivasi, tambahkan anggota ke **Tim** pada proyek yang dituju dan simpan. Jika proyek belum terlihat, cocokkan akun yang sedang dipakai dan periksa daftar anggota proyek. Untuk bukti berupa tautan, atur pula izin baca berkas di layanan asal.
- **Bantuan.** Setiap anggota dapat memeriksa laporan sendiri di **Pengaturan → Data → Bantuan tim**. Saat operator ruang aktif, anggota dapat mengirim laporan kepadanya. Hindari mencantumkan kata sandi atau tautan pribadi.
- **Penangguhan.** Di **Kelola akses tim**, pilih anggota, tulis alasan dan konfirmasikan nama. Penangguhan mengakhiri sesi anggota. Setelah akses dipulihkan, anggota harus masuk kembali.
- **Alih kepemilikan.** Pilih penerima yang akunnya sudah aktif. Pulihkan aksesnya dahulu jika sedang ditangguhkan. Di Vercel, pemilik lama kehilangan hak operator ruang saat pengalihan berhasil. Pemilik baru perlu memverifikasi email untuk membuka **Kelola akses tim**.

### Perbedaan cara menjalankan TeamOur

| Aspek | [Situs utama di Vercel](https://teamour.vercel.app/) | [Versi lokal di GitHub Pages](https://alzakki624-afk.github.io/TeamOur/) | Server mandiri |
| --- | --- | --- | --- |
| Memulai | Pemilik memilih **Daftar → Buat ruang kerja** saat pendaftaran dibuka. | **Daftar → Buat akun dan masuk** | Pemilik menggunakan tautan penyiapan dari terminal server. |
| Anggota | Anggota bergabung dengan akun terverifikasi yang ada atau membuat akun lewat undangan. | Profil anggota lokal berbagi satu akun. | Satu tim dengan akun tersendiri melalui undangan. |
| Penyimpanan | Ruang privat dan akun di PostgreSQL pada Neon. | Data di profil peramban untuk alamat situs tersebut. Sesi terkait tab. | Berkas di direktori privat yang persisten. |
| Berpindah perangkat | Masuk dengan akun yang sama dan akses ruang yang sama. | Data tidak tersinkron otomatis. | Perangkat harus terhubung ke alamat server yang dikonfigurasi. |
| Pemulihan | Verifikasi email agar pemulihan lewat tautan dapat digunakan. | Buat kode sekali pakai di **Profil saya → Keamanan akun** sebelum lupa sandi. Simpan cadangan di luar peramban. | Pemulihan lewat email memerlukan pengirim yang aktif. |

Akun dan pekerjaan lokal di GitHub Pages tetap terpisah dari situs utama di Vercel. Membuka kedua situs di perangkat yang sama tidak memindahkan data di antara keduanya.

### Batas dan pemulihan

- **Undangan.** Pemilik dapat menyalin tautan untuk dibagikan secara pribadi sebelum emailnya terverifikasi. Jika salah penerima, pilih **Cabut tautan** di **Undangan akun**. Perbaiki alamat sebelum membuat undangan baru. Jika tautan kedaluwarsa, minta pemilik membuat tautan baru.
- **Email.** Verifikasi, penggantian email dan pemulihan sandi menggunakan tautan sekali pakai yang berlaku 15 menit. Setelah sandi dipulihkan, masuk kembali dengan sandi baru.
- **Bukti.** Gunakan tautan HTTPS atau paling banyak tiga lampiran PNG, JPG, WebP atau PDF. Batas gabungan per kiriman adalah 250 KB untuk mode lokal dan 2 MB untuk mode tim. Di Vercel, isi ruang beserta perubahan yang dikirim dibatasi 4 MiB termasuk hasil pengodean berkas. Pesan asisten beserta lampiran dibatasi 2,5 MiB. Untuk dokumen besar, pilih tautan dengan hak baca yang sesuai.
- **Draf.** Jika muncul **Perubahan belum tersimpan**, biarkan tab terbuka. Pilih **Periksa** lalu amankan isian dengan opsi unduh yang tersedia sebelum memuat ulang. Periksa versi server terbaru dan terapkan kembali perubahan yang masih diperlukan.
- **Koneksi.** Saat luring atau tab tersembunyi, pemeriksaan berkala dihentikan. Ketika tersambung, pemeriksaan dilanjutkan bertahap. Penyimpanan yang gagal memerlukan pemeriksaan pengguna agar tidak menimpa pekerjaan lain.
- **Cadangan.** Unduh cadangan melalui **Pengaturan → Data** sebelum membersihkan peramban. Ekspor data kerja tidak menyertakan kredensial layanan. Simpan cadangan server terpisah dari penyimpanan utama dan uji pemulihannya di lingkungan terisolasi.

### Memulihkan perubahan bersama

Contoh berikut berlaku untuk ruang dengan server. Anda mengubah judul dan estimasi saat koneksi terputus. Rekan mengubah tenggat dan estimasi di server. Setelah tersambung, buka **Periksa sinkronisasi → Bandingkan tugas dengan server** pada salinan yang tertahan.

| Bidang | Sebelum mengedit | Salinan Anda | Server saat ini | Hasil yang diharapkan |
| --- | --- | --- | --- | --- |
| Judul | Denah | Denah aula | Denah | Dapat dipilih tanpa bentrok. |
| Tenggat | 24 Des | 24 Des | 25 Des | Perubahan rekan tetap tersimpan dan tidak ditawarkan untuk ditimpa. |
| Estimasi | 4 jam | 6 jam | 5 jam | Kedua pihak mengubah nilai. Periksa perbedaan sebelum memilih. |

Pilih tugas, kemudian **Pilih hanya yang tidak bentrok** bila tersedia. Baca hasil **Pratinjau penggabungan** dan peringatan jadwal. Pilih **Ubah pilihan** untuk kembali atau **Kirim bidang pilihan** untuk menyimpan. Periksa kembali keadaan server sebelum membuang salinan. Jika data berubah lagi, perbarui perbandingan.

Jika sudah menutup panel, buka **Pengaturan → Data → Periksa sinkronisasi**. Untuk menggunakan berkas yang pernah diunduh, pilih **Buka salinan perubahan** dan buka berkas JSON dari akun dan ruang asal. Mengimpor berkas hanya menambahkannya ke daftar. Pengiriman memerlukan konfirmasi terpisah.

Salinan lama tanpa nilai awal perlu diperiksa manual. Perbandingan hanya meliputi bidang tugas yang didukung pada tugas yang masih ada. Komentar, lampiran, pembuatan dan penghapusan tugas tidak digabungkan melalui panel ini. Hak edit dan kunci tinjauan tetap berlaku.

## Arsitektur

```mermaid
flowchart LR
    U[Peramban] --> A[React dan TypeScript]
    A --> L[Data lokal pada situs statis]
    A --> V[API tim di Vercel]
    V --> P[(PostgreSQL Neon)]
    A --> S[API server mandiri]
    S --> F[(Direktori data tim)]
    V --> E[Email dan notifikasi]
    S --> E
    V --> D[Dattio jika diaktifkan]
    S --> D
    A --> G[Gerbang percakapan situs statis]
    G --> D
```

Setiap instalasi menggunakan satu jalur penyimpanan. Aplikasi statis dapat memakai layanan percakapan terpisah. Pada layanan bersama, server memeriksa sesi, keanggotaan proyek dan revisi sebelum menyimpan perubahan. Jika dua orang mengirim salinan dari revisi yang sama, penyimpanan kedua dapat menerima respons 409 dan harus memuat data terbaru.

| Bagian kode | Tanggung jawab |
| --- | --- |
| [Application](../src/Application.tsx), [Shell](../src/Shell.tsx), [access](../src/access) | Pemilihan mode akses, sesi, navigasi, formulir dan pemeriksaan sinkronisasi. |
| [home](../src/home), [work](../src/work), [community](../src/community) | Beranda, tugas, anggota, bukti, profil dan pengaturan. |
| [insights](../src/insights), [operations](../src/operations) | Perhitungan beban, risiko, laporan dan alat kerja. |
| [knowledge](../src/knowledge), [chat](../src/chat), [gateway](../gateway) | Pengetahuan lokal, percakapan, lampiran dan gerbang layanan statis. |
| [display](../src/display), [styles](../src/styles) | Pilihan tampilan, tata letak responsif dan komponen visual. |
| [API](../api/teamour.js), [server](../server), [admin](../src/admin) | Pemrosesan permintaan, pemeriksaan hak, penyimpanan dan dukungan. |
| [Pengujian](../tests), [skrip](../scripts) | Pengujian peramban, pengukuran beban, pemeriksaan hasil build dan pengemasan. |

## Pemasangan

Untuk mencoba **situs utama**, cukup gunakan [petunjuk di README](../README.md#5-alur-pengguna). Untuk mengembangkan aplikasi, gunakan Node.js 24.4 atau versi lebih baru dalam lini 24. Dari direktori utama, jalankan `npm ci` lalu `npm run dev`. Buka alamat yang diberikan Vite. Untuk menghasilkan situs statis, jalankan `npm run build` lalu `npm run preview`.

### Vercel dan Neon

1. Impor repositori dari cabang `main` ke Vercel. Pilih Vite, Node.js 24.x dan direktori akar proyek. [Konfigurasi proyek](../vercel.json) mengatur proses instalasi, perintah `npm run build:vercel`, keluaran `dist` dan perutean API.
2. Hubungkan Neon PostgreSQL ke **Production** dengan kredensial kata sandi dan koneksi **Pooled**. Pastikan `DATABASE_URL` tersedia. Skema dibuat oleh server saat koneksi pertama berhasil. Gunakan basis data terpisah untuk pengujian.
3. Untuk pendaftaran pemilik secara terbuka dan anggota melalui undangan, biarkan `TEAMOUR_SETUP_CODE` kosong. Nilai `0` pada `TEAMOUR_SIGNUPS_PER_HOUR` menjeda pembuatan ruang baru. Akun yang sudah ada tetap bisa masuk.
4. Simpan konfigurasi pengirim `GMAIL_USER` dan `GMAIL_APP_PASSWORD` di server bila menggunakan Gmail. Gunakan sandi aplikasi. Aktifkan `DATTIO_API_KEY` untuk asisten daring dan `CRON_SECRET` untuk cadangan terjadwal bila diperlukan. Jangan memberikan awalan `VITE_` pada nilai rahasia.
   - Cocokkan **Base URL** pesanan dengan [panduan Dattio](https://dattioai.com/docs). Untuk layanan lama di `https://bandelbanget.xyz/v1`, tambahkan `DATTIO_LEGACY` sebagai **Config** bernilai `1`. Untuk `https://api.dattioai.com/v1`, biarkan kosong atau isi `0`. Simpan kunci sebagai **Secret**. Server hanya memakai satu alamat untuk katalog, obrolan dan saran proyek.
5. Terbitkan ulang versi Production dan buka `/cek-deploy.html`. Periksa status Neon, pendaftaran, pengirim email, asisten, notifikasi dan cadangan. Verifikasi pengiriman email serta akses dari perangkat kedua menggunakan akun uji. Status konfigurasi hanya menunjukkan bahwa pengaturan terbaca.
6. Uji undangan, penyimpanan, pemulihan sandi dan isolasi antar-ruang. Lihat log fungsi dan pemakaian koneksi sebelum meningkatkan jumlah peserta. Cadangan otomatis menyimpan hingga tujuh salinan harian per ruang di basis data yang sama.

### Admin situs di Vercel

Pengelola instalasi dapat menunjuk **satu akun aktif dengan email terverifikasi**. Pemilik ruang tidak otomatis menjadi admin. Tanpa penunjukan, pemilik terverifikasi tetap dapat mengelola ruang sendiri melalui **Kelola akses tim**.

1. Masuk dengan akun terverifikasi yang dipilih. Buka **Pengaturan → Data → Bantuan tim → Kode akun untuk admin situs** dan salin referensi akun untuk penetapan admin situs. Simpan referensi secara pribadi.
2. Di pengaturan proyek Vercel, isi variabel server `TEAMOUR_SITE_ADMIN_ID` pada lingkungan **Production** dengan referensi tersebut. Terbitkan ulang aplikasi.
3. Masuk kembali dengan akun yang ditunjuk. Akun tersebut langsung membuka **Ringkasan** pada halaman khusus admin situs. Di ponsel, tekan **Menu admin** di kanan atas. Pastikan akun pemilik lain hanya memiliki akses operasional ke ruang sendiri.

Gunakan **Ctrl + K** atau pilih kaca pembesar untuk mencari nama, email lengkap, kode akun atau menu. Pada ponsel, bar bawah berisi **Ringkasan**, **Pengguna**, **Bantuan** dan pencarian. **Kepuasan**, **Layanan** dan **Ruang kerja saya** tersedia di menu kanan atas.

Di **Aktivitas situs**, pilih laporan masuk, jawaban atau penilaian. Pilih rentang 7, 14 atau 30 hari. Gunakan tombol panah saat grafik mendapat fokus untuk membaca jumlah per hari. Waktu grafik dan pencadangan mengikuti UTC. Data cadangan ditampilkan selama tujuh hari terakhir. Di bawah grafik, pilih **Pemakaian** untuk memeriksa kuota atau **Akun** untuk melihat verifikasi, sesi, penangguhan dan pendaftaran.

Tekan ikon panah melingkar untuk memperbarui ringkasan dan daftar yang sedang terbuka. Saat menulis jawaban, Anda dapat memilih **Lihat akun**, kembali ke **Bantuan**, lalu memilih **Lanjutkan jawaban** pada laporan yang sama. Draf hanya disimpan selama panel admin terbuka. Kirim jawaban sebelum memuat ulang halaman, keluar atau beralih ke ruang pribadi.

Panel **Admin situs** menampilkan statistik gabungan akun, ruang kerja, sesi, pemakaian AI dan cadangan. Untuk mengatur pendaftaran publik bagi ruang baru, buka **Layanan**, pilih tindakan lalu ketik `JEDA` untuk menjeda atau `BUKA` untuk membuka kembali. Selama jeda, pengguna lama tetap dapat masuk dan undangan anggota tetap berlaku. Pengaturan instalasi seperti `TEAMOUR_SIGNUPS_PER_HOUR=0` atau kode penyiapan privat tetap membatasi pendaftaran.

Di **Pengguna**, cari sebagian nama, email lengkap atau referensi dari laporan. Alamat email dalam hasil disamarkan. Periksa identitas sebelum mengakhiri sesi, menangguhkan atau memulihkan akses. Tulis alasan dan kata konfirmasi sesuai tindakan. **Riwayat tindakan** memuat 20 perubahan terakhir. Admin tidak dapat menangguhkan dirinya sendiri. Hanya pihak yang menjatuhkan penangguhan (situs atau ruang) yang dapat memulihkannya melalui panel masing-masing.

Di **Bantuan**, admin menjawab laporan yang dikirim khusus ke situs. Pengguna terverifikasi membukanya melalui **Pengaturan → Data → Bantuan admin situs** dan melihat jawaban di tempat yang sama. Setiap akun boleh memiliki tiga laporan terbuka. Jangan kirim alamat email, kunci akses, tautan undangan atau isi proyek. Tiket internal ruang di **Bantuan tim** tetap terpisah.

**Kendala dan kepuasan.** Ketika pekerjaan benar-benar berhenti, pelapor dapat mencentang **Saya tidak bisa melanjutkan pekerjaan**. Hanya saat itu nama profil ikut dicantumkan di laporan. Setiap laporan memiliki referensi untuk mencari akun melalui **Lihat akun**. Pengguna yang berwenang mengelola akun dapat melihat nama profil saat membuka hasil pencarian. Dari **Ringkasan**, pilih **Terhambat** untuk memfilter laporan ini. Admin menjawab dan menutup laporan. Pelapor bisa memberi satu nilai dari 1 hingga 5. **Kepuasan** menampilkan sebaran nilai, jumlah responden per laporan dan median waktu respons. Ini mengukur pengalaman bantuan yang dinilai, bukan kepuasan seluruh pengguna aplikasi.

**Perawatan.** Ringkasan diperbarui setiap menit selama halaman terlihat. Nilai sesi menghitung sesi yang belum kedaluwarsa, termasuk beberapa sesi satu orang. **Layanan → Lengkapi cadangan** hanya tersedia saat ada ruang yang belum memiliki salinan hari ini menurut UTC. Ketik `CADANGKAN` lalu pilih **Jalankan pencadangan**. Tindakan ini dibatasi sekali per menit, tidak menimpa cadangan harian yang sudah ada dan tidak memulihkan data ke ruang. Status konfigurasi tidak menguji penyedia eksternal. Perbaikan kode dan pengaturan rahasia tetap dilakukan melalui rilis terpisah.

**Suara.** Ikon lonceng pengelola membuka **Suara laporan**. Anggota dapat membuka **Pengaturan → Notifikasi → Atur notifikasi**. Pilih **Tetes** atau **Ketuk**, geser volume, pilih **Coba suara** dan simpan. Suara bersifat pilihan per akun, ruang dan peramban. Jam tenang tetap berlaku. Panel admin memberi tanda bila pemeriksaan menemukan laporan terbuka baru dan tab aktif. Di ruang kerja, suara mengikuti pembaruan yang tidak dibisukan setelah ada interaksi pada tab aktif.

**Kembali bekerja.** Untuk berpindah ke ruang sendiri, gunakan **Ruang kerja saya**. Buka menu akun lalu **Kembali ke pusat admin** untuk kembali. Memuat ulang halaman dengan akun admin juga membuka pusat admin. Akun biasa yang membuka alamat admin diarahkan ke Beranda. Server memeriksa kewenangan secara mandiri.

Hak admin situs tidak memberi akses ke isi proyek, kredensial atau isi cadangan. Alih kepemilikan ruang tidak memindahkan penunjukan admin situs. Jika alamat email admin berubah, salin ulang referensi akun. Untuk mencabut atau mengganti penunjukan, hapus atau ganti nilai `TEAMOUR_SITE_ADMIN_ID` lalu terbitkan ulang.

### Server mandiri

<!-- server:start -->

Paket ZIP server menyediakan satu ruang privat untuk tim. Gunakan Node.js 24.4 atau versi lebih baru dalam lini 24. Aplikasi web sudah tersedia di `dist`. Gunakan folder baru, di luar direktori yang tersinkron ke layanan berbagi berkas.

1. Ekstrak paket dan buka terminal di folder yang berisi `package.json`. Jalankan `npm ci --ignore-scripts`, lalu `npm test`. Pemeriksaan lokal membaca daftar integritas, memulai server sementara dan memeriksa halaman awal serta API kesehatan.
2. Salin `env.example` menjadi `.env.local` tanpa menimpa konfigurasi sebelumnya. Atur `TEAMOUR_DATA` ke direktori privat yang persisten di luar aplikasi. Bawaan server adalah `~/.teamour/shared`. Gunakan satu proses per direktori. Batasi akses data dan konfigurasi ke pengelola server.
3. Jalankan `npm start`. Pada instalasi awal, buka tautan penyiapan pribadi dari terminal dalam satu jam dan buat akun pemilik. Jangan membagikan log atau tautan tersebut. Jika kedaluwarsa sebelum ruang terbentuk, mulai ulang layanan.
4. Buka `http://127.0.0.1:4280` pada komputer server. Periksa `/api/health`, undang satu anggota, beri akses ke proyek dan uji pengiriman bukti. Untuk akses jaringan, siapkan TLS, atur `TEAMOUR_HOST`, `TEAMOUR_PORT` dan `TEAMOUR_ORIGIN` ke alamat yang sesuai. Arahkan `TEAMOUR_CERT` dan `TEAMOUR_KEY` ke berkas PEM privat.
5. Pilihan tambahan mencakup pengirim email, operator terverifikasi melalui `TEAMOUR_OPERATOR_ID`, percakapan melalui `DATTIO_API_KEY` dan notifikasi Web Push. Ikuti nama variabel di `env.example`. Rahasiakan semua nilai privat.
6. Data kerja di `workspace.json` memerlukan perlindungan media penyimpanan. Gunakan `TEAMOUR_DAILY_BACKUP=1` untuk tujuh slot cadangan berkala. Untuk salinan manual, hentikan server lalu jalankan `npm run data -- save`. Gunakan `npm run data -- check <berkas>` untuk memeriksa salinan. Jalankan `npm run data -- restore <berkas> <folder-baru>` ke lokasi baru. Ganti penanda sudut dengan jalur sebenarnya. Uji hasilnya di lingkungan terpisah sebelum beralih. Terbitkan ulang undangan setelah pemulihan.

Lisensi antarmuka ada di `dist/licenses/NOTICE.txt`. Lisensi pustaka server terdapat di `SERVER-LICENSES.txt`. [Penjelasan sistem dan cara memasang di Vercel](https://github.com/alzakki624-afk/TeamOur/blob/main/docs/PENJELASAN-SISTEM.md#vercel-dan-neon).

<!-- server:end -->

Pengembang dapat membangun ZIP server sendiri. Jalankan `npm run build` di akar repositori, lalu `node scripts/package-team.mjs dist tmp/TeamOur-Server.zip`. Petunjuk di atas ikut disertakan di dalam ZIP. Paket npm server disimpan sebagai arsip lokal privat. Akses paket tidak diperlukan untuk mencoba versi web.

## Pengujian

### Pemantauan kedua situs

[GitHub Actions](../.github/workflows/availability.yml) menjadwalkan [pemeriksaan ketersediaan](../scripts/check-public.mjs) setiap empat jam. Buka **Actions → Ketersediaan TeamOur** untuk melihat hasil tiap langkah. Pemilik repositori juga dapat memilih **Run workflow** pada cabang `main`. Kedua pemeriksaan dapat dijalankan dari komputer dengan Node.js.

| Jalur | Perintah | Yang diperiksa |
| --- | --- | --- |
| Vercel | `node scripts/check-public.mjs` | Halaman masuk, aset, kebijakan peramban, konfigurasi, kesehatan API dan sesi pengunjung anonim. |
| GitHub Pages | `node scripts/check-public.mjs --legacy` | Halaman, aset dan respons layanan penghubung percakapan untuk alamat GitHub Pages. |

Pemeriksaan GitHub Pages tetap dijalankan bila Vercel gagal. Kedua pemeriksaan tidak membuat akun, mengirim undangan atau meminta jawaban model. Gunakan [skenario dua akun](#satu-skenario-dari-ruang-kosong) untuk memeriksa akses proyek dan pengiriman bukti.

### Pemeriksaan versi terkini

Sebanyak **462 uji aplikasi** dalam 40 berkas serta **119 uji server dan penghubung** lulus di lingkungan lokal. Pengujian terbaru mencakup empat keputusan yang dapat diperiksa ulang.

| Pertanyaan | Cara memeriksa | Hasil |
| --- | --- | --- |
| Apakah kombinasi bukti yang disarankan benar? | [Perhitungan pembanding](../src/insights/reviewPlan.test.ts) memeriksa 80 susunan, masing-masing berisi 24 tugas lanjutan. Untuk dua prioritas dan tiga batas keputusan, semua kombinasi yang diizinkan diperiksa terpisah. | Jumlah tugas siap, jumlah yang mendesak dan jumlah persetujuan cocok dalam 480 perbandingan. |
| Apakah mengganti nama berarti pekerjaan sudah berubah? | [Uji lampiran](../src/work/changes.test.ts) menukar urutan dua berkas identik dan mengganti satu nama. | Hanya satu perubahan nama dilaporkan. Isi yang berbeda tetap terdeteksi meski ukuran sama. |
| Dapatkah salinan lama menimpa hasil rekan? | [Uji penggabungan](../src/access/syncPreview.test.ts) mengubah tenggat, pelaksana dan diskusi pada dua versi. | Tugas digabung dari versi server. Hanya bidang pilihan yang dipakai. Versi kedaluwarsa dan progres di luar rentang ditolak sebelum dikirim. |
| Apakah simulasi bisa dipakai di layar kecil? | [Uji navigasi](../tests/review-flow.spec.ts) mengganti tujuan dan mengeluarkan satu kiriman di lebar 375 dan 1440 piksel. | Alternatif membuka versi bukti yang dituju. Pengguna bisa membaca alasan revisi dan memeriksa ulang tanpa menyetujui bukti. |

**23 skenario Chrome lulus** pada hasil build statis. Sebanyak 18 skenario mencakup tampilan, aksesibilitas otomatis di 11 halaman dalam dua tema, pemulihan, fokus, dan navigasi. Lima skenario lain mencakup keputusan risiko, validasi masuk, estimasi revisi, serta [alur dua peran](../tests/flows.spec.ts) di layar desktop dan ponsel. [Uji pemulihan](../tests/session-sync.spec.ts) memakai respons server simulasi dan memeriksa bahwa hanya perubahan judul diterapkan setelah konfirmasi, sementara estimasi dan deskripsi terbaru dari rekan tetap tersimpan.

[Uji keselarasan](../tests/alignment.spec.ts) membandingkan tepi atas dan bawah kelompok tombol dengan pencarian serta filter. Pemeriksaan mencakup Beban tim, Bukti dan Aktivitas. Ukuran layar disimulasikan di Chrome. Pengujian ini belum mengukur keterbacaan pada perangkat fisik atau pengalaman pengguna pembaca layar.

### Pemeriksaan sebelumnya pada 24 Desember 2026

Hasil berikut berlaku untuk [versi sebelum simulasi giliran](https://github.com/alzakki624-afk/TeamOur/tree/44b1a86). Hasil lintas versi tidak dijumlahkan.

| Cakupan pada cabang utama | Bukti pengujian lokal |
| --- | --- |
| Aturan aplikasi | 448 uji dalam 38 berkas lulus. Di antaranya perhitungan progres, prasyarat ganda, versi kiriman dan tugas di proyek lain. |
| Server dan penghubung | 119 uji lulus. Termasuk pemulihan akses lintas ruang, penugasan anggota aktif, pengalihan pemilik, perubahan bersamaan dan layanan notifikasi. |
| Pengalaman pengguna | 147 skenario Chrome dari 38 berkas lulus dalam beberapa putaran. Alur revisi, pembatalan dan persetujuan diuji pada 1440 × 900 dan 390 × 844. Pemeriksaan aksesibilitas otomatis mencakup 11 halaman dan lima menu admin dalam dua tema. |
| Pemulihan saat membuka aplikasi | [Uji pembukaan](../tests/startup.spec.ts) memutus satu permintaan modul lalu mencoba lagi dengan papan ketik. Uji kedua memeriksa bahwa penanda Vercel tetap mengarah ke layanan tim meskipun skrip konfigurasi tidak tersedia. |
| Ukuran kontrol | [Uji tata letak](../tests/visual-fit.spec.ts) membandingkan tinggi tab dan kontrol formulir serta batas dialog pada 1366 × 768, 768 × 1024, 667 × 375 dan 320 × 568. |

Skenario peramban menggunakan data latihan, ukuran layar simulasi dan respons layanan simulasi untuk beberapa kasus akun, admin dan percakapan. Pengujian ini belum mengukur keberhasilan pengiriman email, mutu jawaban model atau pengalaman dengan pembaca layar di perangkat fisik.

### Pemeriksaan versi 1.0.0

Tabel berikut mencatat pengujian rilis v1.0.0. Hasil uji situs statis berlaku untuk versi lokal di GitHub Pages.

| Lingkup | Hasil yang diperiksa | Hasil pengujian |
| --- | --- | --- |
| GitHub Pages | Dari akun lokal baru, buat anggota dan dua tugas yang saling bergantung. Kirim bukti sebagai pelaksana dan setujui sebagai pemilik. | Situs merespons HTTP 200. Tugas kedua menampilkan prasyarat dan antrean mencatat satu bukti diterima. |
| Aturan aplikasi | Perhitungan, izin, perubahan status, penyimpanan dan kasus batas yang tercakup pada pengujian unit. | 439 pengujian lulus dalam 36 berkas. |
| Server dan penghubung | Akses akun, isolasi ruang, perubahan bersamaan, cadangan, pemulihan dan penghubung layanan. | 73 pengujian lulus. |
| Interaksi peramban | Pembuatan ruang, validasi masuk, pencarian, fokus, hambatan, revisi dan keputusan dua peran. Termasuk Smart Knowledge, preferensi dan pembagian dana. | 12 skenario terpilih lulus. Alur penugasan dan bukti diuji pada 1440 × 900 dan 390 × 844 piksel. |
| Distribusi | Bangun versi statis dan versi Vercel. Pasang server di folder terpisah dan periksa beranda, aset serta API kesehatan. | Kedua build lulus. Paket ZIP server dan hasil instalasi npm dapat dijalankan secara lokal. |

### Mengulang pengujian

Gunakan direktori akar dengan dependensi yang sudah terpasang. Gunakan Google Chrome sesuai `playwright.config.ts`. Jika belum terpasang, jalankan `npx playwright install chrome` terlebih dahulu.

```sh
npm test
npm run test:server
npm run test:e2e -- --workers=1
npm run build:vercel
npm run build
```

Kedua perintah build menulis ke folder `dist` yang sama. Perintah terakhir menghasilkan situs statis. Untuk penilaian manual, ulangi [skenario dua peran](#satu-skenario-dari-ruang-kosong). Periksa apakah fokus terlihat saat berpindah dengan `Tab`, dialog dapat ditutup dengan `Esc` dan kesalahan formulir menunjukkan tindakan yang perlu diperbaiki.

### Beban dan perubahan bersamaan

Pengukuran lokal menggunakan PostgreSQL 18.1, maksimal enam koneksi, 24 tugas per ruang, dan 600 sesi yang sudah disiapkan. Satu skenario menyebar anggota ke 30 ruang, skenario lain mengumpulkan semua anggota di satu ruang. Kolom p95 menyatakan waktu yang mencakup 95% permintaan pada tahap dengan 600 sesi serentak.

| Susunan | Total permintaan terukur | HTTP 200 | Konflik HTTP 409 yang diharapkan | p95 tanpa perubahan | p95 membaca perubahan |
| --- | ---: | ---: | ---: | ---: | ---: |
| 30 ruang, masing-masing 20 anggota | 4.050 | 3.960 | 90 | 290 ms | 986 ms |
| 1 ruang, 600 anggota | 3.789 | 3.786 | 3 | 379 ms | 3.182 ms |

Empat sesi di setiap ruang mencoba menyimpan dari versi awal yang sama. Satu penyimpanan diterima, tiga lainnya mendapat respons konflik agar perubahan pertama tetap terjaga. Percobaan berikutnya memakai versi yang baru dimuat dan berhasil.

Untuk mengulang pengukuran ini di Windows dengan PostgreSQL 18 pada lokasi bawaan, jalankan `npm run test:load -- --postgres` lalu `npm run test:load -- --postgres --one-room`. Skrip membuat lingkungan uji lokal terpisah. Tanpa opsi `--postgres`, pengujian menggunakan basis data tertanam.

**Batas bukti.** Sesi sudah tersedia sebelum pengukuran dimulai. Hasil tersebut belum mengukur 600 proses masuk atau 600 penyimpanan serentak, latensi internet, maupun kapasitas produksi Vercel dan Neon. Sebelum dipakai bersama, uji ulang pada layanan tujuan dengan data latihan, perangkat fisik, pembaca layar dan koneksi yang mewakili peserta.

## Manfaat dan batas penerapan

Pada contoh pameran, keputusan pentingnya adalah kapan denah boleh dicetak. Tim dapat memeriksa waktu pengiriman, alasan revisi dan persetujuan terakhir sebelum meneruskan berkas. Cara serupa dapat diterapkan pada verifikasi pesanan, pemeriksaan laporan kegiatan dan penilaian kelompok.

| Pertanyaan evaluasi | Cara mengukurnya | Batas penafsiran |
| --- | --- | --- |
| Apakah pemeriksaan lebih cepat? | Bandingkan median waktu dari pengiriman bukti sampai keputusan pertama pada dua periode dengan jenis pekerjaan sebanding. | Pisahkan waktu tunggu akibat akhir pekan dan pergantian peninjau. |
| Apakah hambatan lebih cepat ditangani? | Catat durasi antara laporan hambatan dan tindakan pertama. Periksa berapa tugas yang ikut menunggu. | Satu hambatan yang memengaruhi banyak tugas perlu dilihat terpisah. |
| Apakah alih tugas membantu? | Bandingkan jam melebihi kapasitas per anggota sebelum dan sesudah pemindahan. Lihat kembali tenggat yang terpenuhi. | Estimasi yang belum diisi membuat perbandingan kurang lengkap. |
| Apakah tim dapat bekerja mandiri? | Minta pengguna baru membagi tugas, meminta revisi dan menyetujui hasil. Catat langkah yang perlu dibantu dan waktu penyelesaian. | Ulangi pada ponsel dan desktop bersama pengguna dengan kebutuhan berbeda. |

Kumpulkan data awal pada proses lama, sepakati indikator dengan tim, lalu bandingkan pekerjaan sejenis setelah satu siklus pemakaian. Angka efisiensi dan tingkat adopsi perlu diukur bersama pengguna nyata. Catatan aktivitas saja belum cukup untuk menilai kualitas kontribusi seseorang.

## Distribusi dan atribusi

Kode asli TeamOur menggunakan [Lisensi MIT](../LICENSE). Penggunaan, perubahan, penjualan dan distribusi salinan diizinkan dengan tetap menyertakan pemberitahuan hak cipta dan izin MIT pada salinan atau bagian substansial kode. Perangkat lunak disediakan tanpa jaminan. Pustaka, font dan aset pihak ketiga mengikuti lisensinya masing-masing.

Hasil build web menyertakan `licenses/TeamOur.txt` dan `licenses/NOTICE.txt`. Paket server juga memuat `LICENSE` dan `SERVER-LICENSES.txt`. Gunakan cabang `main` untuk melihat perubahan terkini. Arsip v1.0.0 mempertahankan isi saat rilis.

Untuk identitas karya, akses juri dan atribusi pustaka, lihat [README](../README.md#8-tautan-karya) dan [pemberitahuan pihak ketiga](../public/licenses/NOTICE.txt).
