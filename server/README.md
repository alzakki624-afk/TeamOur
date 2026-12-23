# Server TeamOur

Untuk akses antargawai tanpa instalasi Linux, ikuti [Vercel, Neon dan Gmail](../docs/VERCEL.md). Server cloud menggunakan satu fungsi di api/teamour.js dan menyimpan data di PostgreSQL. Langkah berikut berlaku untuk server mandiri pada satu komputer.

## TeamOur untuk uji kolaborasi privat

[Perubahan terbaru dan penggunaan Dattio di mode server](../docs/PERUBAHAN.md)

**Smart Knowledge** memeriksa data yang dapat diakses pengguna di perangkatnya. Buka **AI** di bilah navigasi lalu pilih **Smart Knowledge** atau aktifkan **Lokal** di bawah kolom pesan untuk membatasi percakapan pada fitur lokal.

**Percakapan daring** bersifat opsional. Untuk mengaktifkannya, simpan kunci baru di `DATTIO_API_KEY` pada lingkungan proses server dan muat ulang layanan. Jangan simpan kunci di paket peramban atau repositori. Periksa katalog dengan `node scripts/audit-dattio.mjs` dari direktori utama. Prioritas konfigurasi teks mengikuti DeepSeek V4 Pro, GLM 5.3 dan Kimi K2.8. Untuk gambar, pilihan pertama adalah Kimi K2.8. Akun yang sudah masuk mendapat hingga enam permintaan percakapan per menit. **Statistik proyek** dan **Minta saran** menyertakan jumlah tugas per status setelah pemeriksaan akses. Lihat [cakupan data dan lampiran](../docs/PERUBAHAN.md#asisten-teamour).

Server opsional ini menggunakan Node.js 24 dan satu ruang kerja. Versi statis tetap berjalan mandiri. Data akun lokal di peramban dan data server terpisah.

## Menjalankan di satu komputer

Dari folder proyek dengan dependensi yang sudah terpasang, jalankan

```sh
npm run build
node server/main.mjs
```

1. Buka tautan penyiapan privat dari terminal. Tautan berlaku satu jam. Jika kedaluwarsa sebelum akun dibuat, jalankan ulang server untuk mendapat tautan baru.
2. Buat akun pemilik dan pilih jenis ruang kerja. Gunakan alamat email yang berbeda untuk setiap anggota. Kata sandi harus terdiri dari 12 hingga 256 karakter.
3. Di **Ruang kerja**, pilih **Tambah calon anggota**, isi data, pilih peran, lalu konfirmasi.
4. Di bagian **Undangan akun**, pilih penerima dan **Buat tautan**. Bagikan secara pribadi. Tanpa pengirim yang dikonfigurasi, bagikan tautan secara privat. Tautan hanya bisa digunakan satu kali, dengan email yang sesuai, selama 24 jam. Tautan baru menggantikan tautan lama. Pilih **Cabut tautan** untuk membatalkan.
5. Untuk menguji akun kedua di komputer yang sama, buka tautan dalam profil browser terpisah atau jendela privat. Tambahkan anggota tersebut ke proyek agar proyek terlihat olehnya.
6. Saat masuk kembali, buka `http://127.0.0.1:4280`. Sesi berakhir setelah delapan jam atau saat server dihentikan. Hentikan dengan Ctrl+C.

Tab aktif memeriksa perubahan setiap empat detik dan saat kembali mendapat fokus. Setiap penyimpanan menggunakan versi terakhir ruang kerja. Jika versi sudah berubah, server menolak penyimpanan. Gunakan **Unduh perubahan** untuk menyimpan salinan data Anda, periksa versi terbaru dan masukkan kembali perubahan yang diperlukan.

## Konfigurasi dan batasan

### Tampilan pribadi

Di **Pengaturan > Tampilan**, aktifkan **Sinkronkan tampilan antarperangkat** untuk menyimpan tema, jenis dan ukuran teks, jarak, transparansi, animasi, posisi dan lebar menu, pintasan serta nama menu di akun Anda. Perangkat lain yang masuk ke akun yang sama akan mengikuti perubahan. Matikan pilihan ini di perangkat yang memerlukan pengaturan sendiri. Jika mengaktifkannya kembali, tampilan terpisah di perangkat tersebut akan diganti dengan tampilan akun.

Server menyimpan pilihan tampilan di luar data ruang kerja. Setiap perangkat mengirim versi terakhir yang diterimanya. Jika pengaturan belum tersimpan, periksa sambungan lalu pilih **Muat dari akun** untuk mengikuti versi server atau **Simpan pilihan ini ke akun** untuk menggunakan versi perangkat. Halaman awal setelah masuk, riwayat percakapan dan pilihan **Lokal** tetap disimpan di peramban.

### Perubahan, undangan dan cadangan

Aktivasi akun memerlukan dua isian kata sandi yang sama. Akun yang belum aktif bisa masuk daftar anggota proyek. Tunggu aktivasi sebelum memilihnya sebagai pelaksana atau peninjau. Pemilik dapat melihat riwayat undangan dan mencabut tautan yang masih aktif, termasuk saat ruang diarsipkan.

Status baca dan pengingat pribadi diproses berurutan dengan versi terpisah. Saat sesi habis, salinan yang belum terkonfirmasi tetap ada di memori tab. Masuk kembali dengan akun yang sama di tab tersebut dan periksa **Pengaturan**. Memuat ulang atau menutup tab tetap menghapus salinan sementara. Unduh dahulu data yang belum tersimpan.

Pengelola mendapat angka beban gabungan tanpa judul tugas atau nama proyek di luar aksesnya. Simulasi diperiksa ulang di server. Batas permintaan 6 MB tetap berlaku. Saat menggabungkan pekerjaan antarproyek, server menyisakan 32 KB untuk metadata pengiriman.

Pemilik dapat memilih **Pengaturan**, **Cadangan ruang privat**, lalu **Unduh data kerja**. Pilih **Uji pemulihan berkas** untuk memeriksa salinan ruang yang sama di memori tanpa menimpa data server. Riwayat waktu unduh dan hasil uji berada pada perangkat yang dipakai. Ekspor tersebut hanya berisi data kerja. Untuk memulihkan akun dan konfigurasi layanan, operator tetap memerlukan cadangan server lengkap.

### Salinan layanan terjadwal

Setel `TEAMOUR_DAILY_BACKUP=1` sebelum memulai server untuk mengaktifkan cadangan. Server membaca `workspace.json` saat mulai dan setiap 24 jam selama proses berjalan. Jika berkas belum ada, penyalinan menunggu putaran berikutnya. Server mengganti satu dari tujuh berkas `snapshots/day-N.json` di direktori data sesuai hari UTC. Memulai ulang server pada hari yang sama memperbarui slot itu.

Berkas berisi data ruang dan akun, termasuk hash dan salt kata sandi. Tautan undangan tidak disimpan. Batasi akses direktori, simpan salinan terpisah di media terlindungi, dan cadangkan konfigurasi proses, sertifikat, serta kunci secara terpisah. Salinan lokal tidak menolong jika seluruh disk hilang.

Contoh uji dari akar proyek dengan jalur contoh. Sesuaikan sumber dan gunakan direktori baru yang kosong di luar folder publik.

```js
import { restoreSnapshot } from './server/snapshots.mjs'
await restoreSnapshot('../data/snapshots/day-2.json', '../pemulihan-uji')
```

Jalankan kode sebagai modul Node sesuai versi server. Fungsi memeriksa isi berkas, membuat revisi baru dan menolak menimpa `workspace.json`. Uji dengan proses terpisah pada port lokal dan `TEAMOUR_DATA` yang menunjuk ke direktori uji. Periksa akun, izin, lampiran dan aktivitas sebelum beralih. Buat ulang undangan yang masih diperlukan.

### Menyiapkan akses jaringan

Alamat bawaan hanya bisa diakses komputer server. Untuk uji lintas perangkat pada jaringan privat, operator perlu menyiapkan nama host, sertifikat TLS tepercaya, kunci dan pembatasan akses jaringan. Atur variabel lingkungan sebelum menjalankan server.

| Variabel                      | Arti                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `TEAMOUR_HOST`                | Alamat antarmuka privat server. Bawaan `127.0.0.1`.                                                              |
| `TEAMOUR_PORT`                | Port server. Bawaan `4280`.                                                                                      |
| `TEAMOUR_ORIGIN`              | Origin HTTPS persis seperti yang dibuka pengguna, termasuk port bila diperlukan, tanpa garis miring di akhir.    |
| `TEAMOUR_CERT`, `TEAMOUR_KEY` | Lokasi sertifikat dan kunci server dalam format PEM, di luar proyek.                                             |
| `TEAMOUR_DATA`                | Folder data lokal di luar folder publik dan repositori. Bawaan `~/.teamour/shared`.                              |
| `TEAMOUR_MAILER`              | Lokasi modul ESM tepercaya untuk undangan, verifikasi dan pemulihan. Opsional.                                   |
| `TEAMOUR_OPERATOR_ID`         | Nilai `serviceId` dari satu akun terverifikasi yang ditunjuk operator. Kosong berarti layanan dukungan nonaktif. |
| `TEAMOUR_CHAT_PER_ACCOUNT`    | Jatah permintaan daring per akun per hari UTC. Bawaan 60.                                                        |
| `TEAMOUR_CHAT_PER_SERVER`     | Jatah gabungan per hari UTC. Bawaan 600.                                                                         |

Jalankan satu proses per folder data. Berkas `workspace.json` menyimpan data proyek, lampiran, hash kata sandi dengan salt dan hash token undangan. Isi proyek tidak dienkripsi di berkas. Lindungi folder dengan izin sistem operasi. Hentikan proses sebelum menyalin berkas untuk cadangan. Jangan unggah berkas, kunci, tautan atau hasil ekspor ke repositori.

Mode ini ditujukan untuk uji kolaborasi tim kecil di lingkungan privat. Gunakan data uji. Batas permintaan 6 MB berlaku untuk seluruh data ruang kerja yang dikirim dalam satu penyimpanan. Semua anggota dapat melihat direktori tim. Cadangan harian tersedia melalui `TEAMOUR_DAILY_BACKUP`. Pemantauan produksi perlu disiapkan sendiri.

## Cadangan dan uji pemulihan privat

Ekspor dari aplikasi berisi data kerja. Pemulihan akun memerlukan cadangan server.

1. Tentukan jadwal dan penanggung jawab. Catat waktu cadangan serta versi aplikasi. Hentikan proses, salin direktori data ke lokasi privat berizin terbatas, lalu jalankan kembali layanan. Simpan konfigurasi dan rahasia operator secara terpisah.
2. Siapkan instalasi uji terisolasi dengan versi yang sama. Arahkan `TEAMOUR_DATA` ke direktori uji baru berisi salinan cadangan. Jangan memakai direktori aktif. Gunakan origin uji dan nonaktifkan pengiriman email.
3. Jalankan instalasi uji, periksa akun yang dipulihkan, peran, jumlah proyek, tugas dan lampiran. Catat waktu pemulihan dan selisih yang ditemukan sebelum mempertimbangkan pemulihan layanan aktif.

## Undangan, verifikasi dan pemulihan

Pemilik dapat memeriksa waktu pembuatan, batas berlaku, pencabutan dan aktivasi di **Ruang kerja**. Jika email tersedia, centang **Kirim juga lewat email** setelah memeriksa alamat penerima. Status diterima berarti penyedia menerima pesan. Bila pengiriman gagal atau email belum tersedia, salin tautan dan bagikan secara pribadi. Jika panel ditutup, pilih **Terbitkan pengganti**. Tautan berlaku sekali selama 24 jam. Pencabutan dan penggantian membatalkan tautan lama. Server menyimpan hash tautan.

Secara bawaan, layanan email nonaktif. Versi statis dan aktivasi melalui undangan tetap berjalan. Agar anggota bisa memverifikasi email atau memulihkan akun, operator perlu menyiapkan pengirim email dan mengatur `TEAMOUR_MAILER` ke berkas `.mjs` di luar repositori. Modul berjalan dengan hak proses server. Gunakan hanya modul yang diperiksa operator.

Modul harus mengekspor fungsi asinkron `sendMail({ to, purpose, url, expiresAt, signal })`. Kirim tautan persis sebagaimana diterima, termasuk bagian setelah tanda pagar. Tujuan `invite` untuk undangan, `verify` untuk konfirmasi alamat saat ini, `change` untuk verifikasi alamat baru dan `recover` untuk penggantian kata sandi. Nilai `expiresAt` dalam milidetik sejak epoch. Pengirim harus menghormati `AbortSignal`, menyelesaikan operasi setelah penyedia menerima pesan, dan melempar galat bila gagal. Batas pengiriman 10 detik. Jangan mencatat isi pesan, tautan atau rahasia penyedia ke log.

1. Anggota yang sudah masuk memilih **Profil saya** lalu **Verifikasi email**, membuka tautan di kotak masuk dan memilih **Konfirmasi email**.
2. Dari halaman masuk, pilih **Lupa kata sandi?** dan masukkan alamat yang telah terverifikasi. Hanya akun aktif dengan alamat terverifikasi yang menerima tautan. Pesan konfirmasi seragam untuk menjaga kerahasiaan status akun. Bila pesan belum tiba, periksa spam lalu coba lagi setelah satu menit. Anggota yang belum mengaktifkan akun perlu meminta undangan baru.
3. Buka tautan pemulihan dan masukkan kata sandi baru dua kali. Pemulihan berhasil mengakhiri semua sesi akun tersebut.

Untuk mengganti alamat masuk, pilih **Profil saya**, lalu **Ubah email** di bagian Ruang bersama. Alamat lama harus sudah terverifikasi. Masukkan alamat baru dan kata sandi saat ini. Buka tautan yang diterima di alamat baru, masukkan kembali alamat tersebut, lalu pilih **Gunakan email baru**. Alamat lama tetap berlaku hingga konfirmasi berhasil. Setelah itu, masuk kembali pada setiap perangkat.

Tautan verifikasi, pemulihan dan penggantian email berlaku sekali selama 15 menit, dibatasi satu pengiriman per tujuan per akun per menit setelah pengiriman berhasil, dan tidak berlaku setelah server dimulai ulang. Pengujian menggunakan kotak masuk sementara di memori tanpa mengirim pesan sungguhan.

Uji integrasi dua sesi memakai port lokal dan direktori sementara. Jalankan `node --test server/server.test.mjs`.

## Dukungan, kuota dan keputusan akses

Setiap akun tim dapat memeriksa pemakaian melalui **Pengaturan > Data > Bantuan dan pemakaian**. Satu pengiriman ke penyedia percakapan atau saran memakai satu jatah, termasuk saat respons penyedia gagal. Pemeriksaan katalog, pemeriksaan akun dan analisis lokal tidak mengurangi jatah harian. Kuota harian bertahan saat layanan dimulai ulang. Batas per menit tetap berlaku. Respons 429 untuk jatah harian menyertakan `Retry-After` dalam detik. Jumlah pengiriman membatasi frekuensi, sedangkan biaya aktual mengikuti tarif dan token penyedia.

Untuk menugaskan operator, siapkan akun biasa, verifikasi email dan hentikan server sebelum memeriksa berkas data privat. Cocokkan akun yang dipilih di `accounts` dalam `workspace.json`. Gunakan hanya nilai `serviceId` untuk `TEAMOUR_OPERATOR_ID`, lalu mulai ulang layanan. Jangan salin berkas akun ke aplikasi klien. Kosongkan pengaturan dan mulai ulang untuk mencabut penugasan. Hak operator terpisah dari keanggotaan proyek. Pemilik ruang juga memerlukan penugasan ini.

**Pengaturan > Data > Operasional server** menampilkan nama, peran dan status akun, jumlah pemakaian hari ini, waktu modifikasi salinan terjadwal terakhir, serta 200 penyimpanan terakhir dengan pelaku, jumlah perubahan anggota dan verifikasi tugas. Panel tidak mengambil isi proyek, riwayat percakapan, sandi atau email. Akun lain selain pemilik dapat ditangguhkan dan diaktifkan kembali setelah operator mengetik nama lengkap dan alasannya. Penangguhan mengakhiri seluruh sesi anggota. Layanan menyimpan 200 keputusan akses terakhir.

Laporan dapat dibuat saat operator aktif. Pengirim dan operator bisa melihat isinya. Operator dapat menjawab dan menutup laporan. Setelah jawaban tersedia, buka **Sudah dijawab**. Batas per akun adalah tiga laporan terbuka dan sepuluh kiriman per 24 jam. Laporan tertutup disembunyikan setelah 90 hari dan dibersihkan pada penulisan dukungan berikutnya. Cadangan lama dapat tetap berisi laporan.

## Pemeriksaan versi dan beban

Gunakan `node scripts/inspect-team-backup.mjs /lokasi/salinan.json` untuk memvalidasi format, kecocokan akun dan urutan bukti tanpa memulihkan atau mencetak data pribadi. Salinan versi awal tanpa penanda versi diperlakukan sebagai versi 1. Pemulihan menghasilkan versi 2, menambahkan ID layanan yang belum ada, mengganti revisi dan mempertahankan berkas sumber. Pembukaan pertama ruang lama oleh server menyimpan berkas asli sebagai `workspace.before-service-*.json` di folder privat sebelum menetapkan ID layanan. Lindungi salinan ini seperti data aktif.

Jalankan `node scripts/benchmark-team.mjs` untuk mengukur baca dan tulis pada 1, 2, dan 4 sesi pemilik bersamaan dengan 25, 100, dan 250 tugas beserta bukti sintetis. Skrip menggunakan server dan direktori sementara di perangkat ini. Lima putaran sengaja menulis revisi yang sama, lalu skrip mengambil data terbaru dan mengulang setiap penulisan yang ditolak secara berurutan. Persentil ke-95 mencakup permintaan yang berkonflik. RSS diambil dari satu proses server dan klien setelah permintaan. Hasil pengukuran kecil ini belum mewakili ratusan penulis atau lampiran biner besar.

Pemeriksaan kesehatan server privat tersedia di `GET /api/health` dengan jawaban `{"ok":true}`. [Pemantauan situs publik dan pemulihan rilis](../docs/PEMANTAUAN.md) berjalan terpisah.

## Notifikasi perangkat

Web Push bersifat opsional untuk ruang bersama. Siapkan pasangan kunci VAPID lewat pustaka web-push pada lingkungan pengelola. Simpan kunci publik pada `TEAMOUR_PUSH_PUBLIC`, kunci privat pada `TEAMOUR_PUSH_PRIVATE` dan alamat kontak HTTPS atau mailto pada `TEAMOUR_PUSH_CONTACT` di proses server. Jangan masukkan kunci privat ke repositori atau variabel Vite. Muat ulang layanan setelah konfigurasi berubah. Gunakan HTTPS untuk akses jaringan.

Dalam sesi aktif, pengguna dapat memilih **Pengaturan > Atur notifikasi > Aktifkan di perangkat ini** di peramban yang mendukung Push API. Langganan berlaku selama sesi masuk tersebut. Tab boleh ditutup. Saat keluar, sesi habis atau layanan dimulai ulang, pengiriman berhenti. Pengguna dapat memilih untuk mengaktifkan kembali sesudah masuk. Layanan mengirim isyarat tanpa konten proyek untuk peristiwa baru yang dialamatkan ke pengguna. Beberapa kejadian dalam 30 detik digabung menjadi satu pemberitahuan. Jenis yang dibisukan dan jam tenang menggunakan preferensi tersimpan serta zona waktu saat aktivasi. Pengingat terjadwal tetap muncul dalam aplikasi.

Tes `server/device-alerts.test.mjs` menggunakan pengirim lokal pengganti. Sebelum peluncuran periksa izin peramban, notifikasi saat tab ditutup, perilaku setelah keluar dan pencabutan langganan pada perangkat uji.
