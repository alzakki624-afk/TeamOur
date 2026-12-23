# TeamOur di Vercel tanpa terminal

Anda cukup memakai peramban. Vercel mengambil kode dari GitHub, menjalankan TeamOur, dan memberi alamat HTTPS berakhiran `.vercel.app`. Neon menyimpan akun dan pekerjaan tim agar bisa dibuka dari perangkat lain. Anda tidak perlu mengunggah ZIP, membeli domain, atau membiarkan laptop menyala.

**Cara bergabung menentukan ruang kerja.** Tombol **Daftar** membuat ruang privat baru bagi pemilik. Anggota tim membuka **tautan undangan** dari pemilik. Satu alamat email hanya bisa aktif di satu ruang pada situs ini. Untuk uji bersama, siapkan dua alamat yang Anda kuasai. Daftarkan alamat pertama saja.

| Yang ingin Anda pakai | Yang perlu disiapkan |
| --- | --- |
| Akun, proyek, tugas, sinkronisasi, undangan lewat tautan pribadi | GitHub, Vercel dan satu database Neon |
| Verifikasi, ganti email, pemulihan kata sandi, undangan lewat email | Gmail dengan Verifikasi 2 Langkah dan sandi aplikasi |
| AI daring | Email pengguna terverifikasi dan kunci Dattio pengganti |
| Cadangan terjadwal pada hari tanpa aktivitas | Satu rahasia acak untuk `CRON_SECRET` |

> **Sebelum mengganti situs lama**, buka situs tersebut di profil peramban yang biasa dipakai. Pilih **Pengaturan → Data → Unduh cadangan** dan simpan berkas secara pribadi. Akun lokal, kata sandi dan data di peramban tidak berpindah otomatis ke Neon. Jangan hapus data situs lama.

## 1. Hubungkan proyek ke GitHub

Buka [TeamOur di GitHub, cabang main](https://github.com/alzakki624-afk/TeamOur/tree/main). Di daftar teratas, cari `package.json`, `vercel.json` dan folder `api`. Buka `package.json` dan cari `build:vercel`. Jika belum ada, pastikan perubahan versi server sudah masuk ke `main`. Vercel hanya mengambil berkas yang sudah ada di GitHub.

### Jika belum punya proyek TeamOur di Vercel

1. [Masuk ke Vercel](https://vercel.com/login) dengan **Continue with GitHub**. Pilih akun yang dapat mengakses `alzakki624-afk/TeamOur`.
2. Buka [New Project](https://vercel.com/new). Pada **Import Git Repository**, cari `TeamOur` dan klik **Import** di baris repositori tersebut. Jika belum muncul, klik **Adjust GitHub App Permissions** atau **Configure GitHub App**, izinkan Vercel mengakses TeamOur, simpan, lalu cari lagi. [Petunjuk izin GitHub](https://vercel.com/docs/git/vercel-for-github#grant-the-vercel-github-app-access-to-the-repository).
3. Beri nama proyek, misalnya `teamour` jika tersedia. Cocokkan pengaturan di bagian 2, lalu klik **Deploy**. Buka dasbor proyek. Pesan **Database belum terhubung** wajar sebelum bagian 3.

### Jika proyek TeamOur sudah ada

1. Dari [dasbor Vercel](https://vercel.com/dashboard), buka proyek yang alamatnya ingin Anda pertahankan. Periksa **Settings → Git**. Pastikan repositori yang terhubung adalah `alzakki624-afk/TeamOur`.
2. Buka **Settings → Environments → Production → Branch Tracking**. Pilih `main` dan simpan jika perlu. Cabang `gh-pages` berisi situs statis lama. [Pengaturan cabang produksi](https://vercel.com/docs/git#customizing-the-production-branch).
3. Pertahankan proyek dan database yang sudah berisi data. Periksa pengaturan di bagian 2. Terbitkan ulang setelah semua pengaturan siap.

## 2. Cocokkan pengaturan build

Saat impor, buka **Build and Output Settings**. Untuk proyek yang sudah dibuat, buka **Settings → Build and Deployment**. Teks perintah di tabel adalah nilai kolom Vercel. Anda cukup memeriksanya di layar.

| Kolom | Nilai |
| --- | --- |
| Framework Preset | `Vite` |
| Root Directory | `./`, folder paling atas yang berisi `package.json` |
| Install Command | Biarkan otomatis. `vercel.json` menjalankan `npm ci` dan menyiapkan server. |
| Build Command | `npm run build:vercel` |
| Output Directory | `dist` |
| Node.js Version | `24.x`. Jika pilihan belum muncul saat impor, atur setelah proyek terbentuk lalu klik **Save**. |

Jika proyek lama masih menampilkan `npm ci` dan `npm run build`, Anda bisa mematikan **Override** lama. Vercel mengutamakan pengaturan dalam [berkas vercel.json](https://vercel.com/docs/project-configuration/vercel-json). Pastikan hasil akhirnya mengikuti tabel di atas. [Pengaturan build Vercel](https://vercel.com/docs/builds/configure-a-build) dan [pilihan versi Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## 3. Hubungkan Neon hanya ke Production

**Production** adalah situs utama yang akan Anda bagikan. Jika `DATABASE_URL` sudah terhubung ke database TeamOur yang benar dengan kata sandi, langsung ke bagian 4. Jika Anda sudah membuat database di Vercel tetapi belum menghubungkannya, langsung ke nomor 4 di bawah.

1. Buka [Neon di Vercel Marketplace](https://vercel.com/marketplace/neon/neon), lalu klik **Install**. Untuk penyiapan baru, pilih **Create New Neon Account → Continue**. Di **Choose Team**, pilih tim Vercel yang memiliki proyek TeamOur.
2. Pada **Configuration and Plan**, pilih wilayah yang dekat dengan [lokasi Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region) di **Settings → Functions → Function Regions**. Untuk database baru, Anda bisa mematikan **Auth** dan **Realtime**. TeamOur mengurus login dan sinkronisasi sendiri. Periksa harga dan batas pemakaian paket sebelum melanjutkan.
3. Pada **Confirmation**, beri nama misalnya `teamour-db`. Di **Credential Types**, gunakan autentikasi **Password**. Biarkan **OIDC tokens** tidak terpilih karena TeamOur memerlukan alamat koneksi yang berisi kata sandi. Klik **Create → Continue**. [Langkah resmi Neon beserta pilihan kredensial](https://neon.com/docs/guides/vercel-managed-integration).
4. Di **Connect a Project**, pilih proyek TeamOur. Jika database sudah tersedia di Vercel, Anda juga bisa masuk lewat **Storage → nama database → Connect to Project**.
5. Di **Environments**, sisakan **Production** saja. Hapus centang **Preview** dan **Development**. Kosongkan **Connection Name** agar nama variabel tetap `DATABASE_URL`. Biarkan **Sensitive** aktif dan **Create database branch for deployment** kosong. Klik **Connect**. [Pilihan koneksi proyek Neon](https://neon.com/docs/guides/vercel-managed-integration#connecting-the-database-to-a-vercel-project).
6. Kembali ke proyek TeamOur → **Environment Variables**. Cari nama `DATABASE_URL` untuk **Production**. Cukup cek nama dan lingkungannya. Vercel mengisi nilainya otomatis dan TeamOur membuat tabel saat terhubung. [Cara kerja penyimpanan di Vercel](https://vercel.com/docs/marketplace-storage).

Jika proyek sudah terhubung dan Anda ingin meninjau pilihan lingkungan, buka **Storage → nama database → Projects → ⋮ → Update Project Connection**.

## 4. Aktifkan email, AI dan cadangan

Di halaman proyek, buka **Environment Variables** dari menu samping atau **Settings**. Untuk setiap variabel, pilih **Add New**, isi **Name** atau **Key** dan **Value**, pilih **Production** saja, lalu **Save**. Jika namanya sudah ada, gunakan **Edit**. Gunakan tipe **Secret** untuk sandi dan kunci. Di sebagian tampilan namanya **Sensitive**. [Petunjuk variabel Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables) dan [cara kerja Secret](https://vercel.com/docs/environment-variables/sensitive-environment-variables).

Masukkan nilai saja di **Value**, tanpa tanda kutip atau nama variabel. Jangan menambahkan awalan `VITE_` pada rahasia. Jangan menaruh sandi, kunci, alamat koneksi database atau tautan pribadi di GitHub, percakapan, maupun tangkapan layar.

### Email dari Gmail

1. Masuk ke akun Google yang akan mengirim email TeamOur. Aktifkan **Verifikasi 2 Langkah** di [Keamanan Akun Google](https://myaccount.google.com/security).
2. Buka [Sandi aplikasi Google](https://myaccount.google.com/apppasswords). Beri nama `TeamOur`, klik **Buat**, lalu simpan sandi aplikasi 16 karakter yang muncul. [Ketentuan sandi aplikasi Google](https://support.google.com/accounts/answer/185833?hl=id).
3. Di Vercel, isi `GMAIL_USER` dengan alamat lengkap akun pengirim. Isi `GMAIL_APP_PASSWORD` dengan **sandi aplikasi** tadi. Spasi antarkelompok boleh dihapus. Jangan gunakan kata sandi utama Gmail.

TeamOur membuat kunci notifikasi perangkat (VAPID) secara otomatis dan memakai alamat Gmail pengirim sebagai kontak bila tersedia. Pilih alamat pengirim yang sesuai untuk layanan ini.

### AI daring dan cadangan tambahan

| Nama | Nilai yang dimasukkan |
| --- | --- |
| `DATTIO_API_KEY` | Kunci baru dari penyedia. Minta penyedia mencabut kunci lama yang pernah dibagikan, lalu simpan penggantinya hanya di Vercel untuk aplikasi ini. Selama menunggu, gunakan **AI → Lokal**. |
| `CRON_SECRET` | Buat rangkaian acak unik minimal 32 karakter dengan pembuat kata sandi di pengelola kata sandi Anda. Gunakan huruf dan angka tanpa spasi. Vercel memakainya untuk menjalankan cadangan harian saat ruang tidak aktif. [Pengamanan jadwal di Vercel](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs#securing-cron-jobs). |

TeamOur menyimpan satu cadangan per ruang saat perubahan pertama tersimpan setiap hari menurut waktu UTC. Hari baru dimulai pukul 07.00 WIB. Jadwal tambahan mencakup hari tanpa perubahan. Tujuh salinan terakhir tiap ruang ada di database yang sama. Sebagai pemilik, simpan juga salinan terpisah lewat **Pengaturan → Data → Unduh data kerja**.

### Pengaturan yang bisa dibiarkan kosong

- Biarkan `TEAMOUR_SETUP_CODE` kosong agar **Daftar** tetap terbuka dan setiap pemilik mendapat ruang privat sendiri.
- Biarkan `TEAMOUR_ORIGIN` kosong untuk alamat bawaan `.vercel.app`. Bila kelak memakai [domain sendiri di Vercel](https://vercel.com/docs/domains/working-with-domains/add-a-domain), Anda bisa membatasi layanan ke satu alamat, misalnya `https://tim.contoh.id` tanpa garis miring di akhir. Alamat lain akan ditolak.
- Biarkan `TEAMOUR_ALLOW_PREVIEW` kosong. TeamOur menutup pratinjau secara bawaan. Bila perlu menguji **Preview**, gunakan database pengujian terpisah berisi data rekaan dan isi `TEAMOUR_ALLOW_PREVIEW` dengan `1` khusus di **Preview**. Pisahkan seluruh rahasia dari Production.

## 5. Terbitkan versi terbaru dan periksa hasilnya

1. Di proyek TeamOur, buka **Deployments**. Cocokkan cabang dan kode perubahan terbaru dengan `main` di GitHub.
   - Jika versi terbaru sudah muncul, pilih baris **Production** itu → **⋯ → Redeploy → Redeploy**. Ulangi setelah mengganti variabel. [Cara menerbitkan ulang](https://vercel.com/docs/deployments/managing-deployments#redeploy-a-project).
   - Jika yang tampil masih versi lama, pilih **Create Deployment**, masukkan `main` dan klik **Create Deployment**. Cara ini mengambil kode terbaru. [Menerbitkan dari cabang Git](https://vercel.com/docs/git#creating-a-deployment-from-a-git-reference).
2. Tunggu **Production → Ready**. Buka **Settings → Domains** dan salin [alamat produksi utama](https://vercel.com/docs/deployments/generated-urls) yang berakhiran `.vercel.app`. Gunakan alamat yang sama untuk semua pengujian.
3. **Cara termudah.** Tambahkan `/cek-deploy.html` sesudah nama situs, misalnya `https://nama-proyek.vercel.app/cek-deploy.html`. Tekan **Enter**. Tunggu sampai baris **Neon PostgreSQL** menunjukkan **Terhubung**. Jika terlihat **Perlu diperiksa**, ikuti petunjuk di sana. Klik **Periksa lagi** setelah memperbaikinya. Untuk kombinasi ruang privat dan pendaftaran umum, cari **Pendaftaran → Terbuka**. Klik **Buka aplikasi** di kanan atas. Halaman ini tidak memakai kuota AI dan tidak menampilkan sandi.
4. **Opsional, untuk melihat status teknis.** Di tab baru, tempel alamat situs dan tambahkan `/api/config` setelah nama domain. Contohnya `https://nama-proyek.vercel.app/api/config`. Ganti `nama-proyek.vercel.app` dengan domain Anda. Tekan **Enter**, lalu ulangi dengan `/api/health`.

| Alamat yang ditambahkan | Tanda berhasil |
| --- | --- |
| `/api/config` | `"ready":true` dan `"registration":"public"`. Jika belum siap, cocokkan nilai `issue` dengan bagian 7. |
| `/api/health` | `"ok":true`. Layanan dapat mengakses database. |
| Keduanya | `mail` untuk email, `push` untuk notifikasi, `backup` untuk cadangan perubahan pertama dan `scheduledBackup` untuk jadwal tambahan. AI ditulis `ai` pada config dan `chat` pada health. |

Nilai `true` pada fitur tambahan berarti konfigurasinya terdeteksi. Uji layanan melalui bagian 6. Fitur pilihan yang belum diatur bisa bernilai `false` dan ruang kerja tetap dapat digunakan.

## 6. Uji sebagai pemilik dan anggota

1. **Akun pemilik.** Buka alamat utama. Klik **Daftar**, isi formulir dengan kata sandi minimal 12 karakter, lalu klik **Buat ruang kerja**. Jika email sudah aktif, pilih **Profil saya → Ruang bersama → Verifikasi email**. Buka pesan terbaru, klik **Verifikasi email**, lalu **Konfirmasi email** di TeamOur. Pemilik terverifikasi menjadi operator ruangnya sendiri.
2. **Undangan.** Buka **Ruang kerja → Tambah calon anggota**. Masukkan nama dan email kedua yang belum terdaftar. Simpan dan pilih penerima di **Undangan akun**. Setelah email pemilik terverifikasi, centang **Kirim juga lewat email** dan klik **Kirim undangan**. Untuk berbagi manual, kosongkan centang lalu pilih **Buat tautan → Salin tautan**. Kirim secara pribadi. Undangan berlaku sekali selama 24 jam.
3. **Akun anggota.** Di ponsel atau jendela samaran terpisah, buka tautan lengkap dari undangan. Isi alamat kedua dan kata sandi dua kali. Pilih **Aktifkan akun**.
4. **Sinkronisasi.** Sebagai pemilik, pilih **Proyek → Buat proyek**, centang akun kedua di **Anggota proyek** dan simpan. Buat satu tugas untuk anggota. Pastikan tugas muncul di **Tugas saya** pada perangkat kedua. Ubah statusnya dan periksa dari akun pemilik. Muat ulang lalu masuk kembali untuk memastikan perubahan tersimpan.
5. **Notifikasi.** Dalam sesi biasa, pilih **Pengaturan → Notifikasi → Notifikasi perangkat → Aktifkan di perangkat ini**. Izinkan notifikasi. Minta akun lain memberi tugas saat sesi masih aktif dan di luar jam tenang.
6. **AI.** Pada akun yang emailnya sudah terverifikasi, buka **AI**, matikan **Lokal**, lalu kirim satu pertanyaan tanpa data pribadi. Pengujian ini memakai kuota Dattio.
7. **Pemulihan akun.** Keluar dari akun yang sudah terverifikasi. Pilih **Lupa kata sandi?**, masukkan email dan klik **Kirim tautan pemulihan**. Buka tautan terbaru, simpan kata sandi baru, lalu masuk lagi. Pemulihan mengakhiri sesi lama. Tautan verifikasi, pemulihan dan penggantian email berlaku sekali selama 15 menit.
8. **Cadangan.** Sebagai pemilik terverifikasi, buka **Pengaturan → Data → Operasional server** dan periksa **Cadangan server terakhir**. Jika memakai `CRON_SECRET`, setelah jadwal pertama cek **Schedules → Cron Jobs → View Logs** di Vercel. Status `2xx` menandakan permintaan berhasil. [Memeriksa jadwal Vercel](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).

Jika ingin menguji **Ubah email**, gunakan akun uji terverifikasi dan satu alamat lain yang belum terdaftar. Buka **Profil saya → Ruang bersama → Ubah email**. Isi alamat baru dan kata sandi saat ini. Buka pesan di alamat baru, masukkan kembali alamat itu dan klik **Gunakan email baru**. Setelahnya, masuk lagi dengan alamat baru.

**Sebelum membagikan alamat**, buka domain utama di jendela samaran. Pastikan halaman masuk TeamOur tampil tanpa permintaan login Vercel. Berikan alamat utama kepada juri yang akan membuat ruang sendiri. Untuk mengakses ruang contoh, setiap juri perlu undangan pribadi dan akses ke proyek terkait.

## 7. Jika ada kendala

**Keterangan penting.** Status **Diatur** atau **Kunci terpasang** menunjukkan pengaturan terbaca. Pengiriman email, jawaban AI dan izin notifikasi perlu dicoba dengan akun Anda. Untuk ruang ini, pemilik yang telah memverifikasi email juga dapat mengelola tiket bantuan dari ruang miliknya. Ia tidak mempunyai akses ke ruang milik orang lain. Sesi berlangsung maksimal 8 jam. Saat halaman terlihat, pembaruan diperiksa tiap 12 detik. Bila perubahan terjadi bersamaan, muat versi terbaru sebelum menyimpan ulang.

Di Vercel, batasi satu pengiriman perubahan ruang hingga 4 MiB termasuk data yang sudah ada, teks dan lampiran yang dikodekan. Pesan AI beserta lampiran dibatasi 2,5 MiB per pengiriman. Untuk dokumen besar pakai tautan dengan izin yang dibatasi ke tim. [Batas permintaan fungsi Vercel](https://vercel.com/docs/functions/limitations).

| Yang terlihat | Yang perlu diperiksa |
| --- | --- |
| Build gagal atau `/api/config` menampilkan halaman web atau 404 | Di **Deployments**, buka versi terkait → **Build Logs**. Periksa kesalahan pertama, cabang `main`, folder paling atas, `vercel.json` dan `npm run build:vercel`. Gunakan **Create Deployment** bila kode masih lama. |
| Diminta masuk Vercel atau `preview_disabled` | Buka domain **Production**. Jika perlu, tinjau [Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection) agar domain produksi dapat dibuka publik dan pratinjau tetap terlindungi. |
| `database_missing` | Periksa sambungan Neon ke proyek yang benar, `DATABASE_URL` tanpa awalan dan lingkungan **Production**. Klik **Redeploy**. |
| `database_unavailable` | Cek status dan batas paket Neon. Di **Storage → nama database → Open in Neon → Connect**, periksa cabang produksi, database, peran dan autentikasi dengan kata sandi. [Detail koneksi Neon](https://neon.com/docs/connect/connect-from-any-app). Jangan hapus database. |
| `settings`, `setup_code` atau tombol **Daftar** hilang | Periksa alamat yang dibuka. Untuk pola publik di panduan ini, kosongkan `TEAMOUR_SETUP_CODE` dan gunakan `TEAMOUR_ORIGIN` hanya bila sengaja membatasi domain. Terbitkan ulang. |
| Email belum tiba atau pilihan sandi aplikasi tidak ada | Pastikan `mail` bernilai `true`, periksa spam dan tunggu satu menit sebelum meminta ulang. Pemulihan memerlukan akun aktif terverifikasi. [Google membatasi sandi aplikasi pada sebagian akun](https://support.google.com/accounts/answer/185833?hl=id). Jika sandi utama Gmail diganti, buat sandi aplikasi baru, perbarui Vercel dan klik **Redeploy**. |
| AI daring belum menjawab | Periksa verifikasi pengguna, `chat` pada health, kuota penyedia dan kunci pengganti di Vercel. Gunakan **Lokal** selama pemeriksaan. |

Saat meminta bantuan, sertakan nama langkah, status, waktu dan nilai `issue` saja. Rahasiakan isi variabel, tautan akun, kuki serta data anggota.
