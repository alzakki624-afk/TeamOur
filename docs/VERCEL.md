# TeamOur di Vercel tanpa terminal

## Semua isian dalam satu tempat

**Versi untuk peluncuran lebih dari 500 pengguna aktif.** Pakai satu berkas ini sampai selesai. Semua nama kolom, tautan, kode pengaturan, urutan klik, dan cara memeriksa hasil ada di sini. Simpan nilai rahasia langsung di proyek Vercel pada lingkungan **Production**. Jangan tempel nilai rahasia dalam dokumen ini, GitHub, tangkapan layar, atau chat.

### A. Data proyek

| Apa yang diminta | Apa yang dipilih atau diisi |
| --- | --- |
| Akun GitHub | [alzakki624-afk](https://github.com/alzakki624-afk) |
| Alamat repositori | [https://github.com/alzakki624-afk/TeamOur](https://github.com/alzakki624-afk/TeamOur) |
| Impor Vercel | [Login](https://vercel.com/login) lalu [New Project](https://vercel.com/new) atau [dasbor proyek yang sudah ada](https://vercel.com/dashboard) |
| Nama proyek | `teamour` jika tersedia. Bila sudah dipakai pilih nama lain. |
| Production Branch | `main` |
| Framework dan Node.js | `Vite` serta `24.x` |
| Root Directory | `./`, yaitu folder teratas |
| Install Command | `npm ci && node scripts/build-cloud.mjs` |
| Build Command | `npm run build:vercel` |
| Output Directory | `dist` |
| Perintah di laptop, SQL, ZIP | Tidak diperlukan. Biarkan pengaturan build otomatis dari `vercel.json`. |
| Wilayah | Pilih [wilayah fungsi Vercel](https://vercel.com/docs/functions/configuring-functions/region) yang sama atau sedekat mungkin dengan lokasi database Neon. Untuk pengguna Indonesia, periksa apakah Singapura tersedia pada kedua layanan dan paket Anda. |
| Database | [Neon di Marketplace](https://vercel.com/marketplace/neon/neon). Nama contoh `teamour-db`, jenis kredensial **Password**, koneksi **Pooled**, hanya **Production**. |
| Alamat publik | Di Vercel buka **Settings → Domains** setelah deploy. Salin alamat produksi yang ditampilkan. Nama domain belum dapat ditentukan sebelum proyek dibuat. |

### B. Isian di Environment Variables

Di proyek Vercel, buka **Environment Variables → Add New**. Satu baris tabel berarti satu nama variabel. Gunakan **Production** saja. Untuk sandi, kunci, dan koneksi database gunakan **Secret** atau **Sensitive** jika tersedia. Nama di kolom pertama boleh disalin. Nilai sandi dan kunci harus berasal dari akun Anda. Jangan menyalin kalimat penjelasan menjadi nilai.

| Name atau Key | Asal Value | Perlu untuk |
| --- | --- | --- |
| `DATABASE_URL` | Terisi otomatis oleh integrasi Neon. Pada [koneksi pooled](https://neon.com/docs/connect/connection-pooling), nama host sebelum titik pertama diakhiri `-pooler`. Jangan mengirimkan alamat koneksi kepada siapa pun. | Akun dan pekerjaan tim. Jika integrasi hanya menyediakan `POSTGRES_URL` dengan kredensial yang sesuai, TeamOur juga dapat membacanya. |
| `GMAIL_USER` | Alamat Gmail lengkap akun pengirim yang Anda gunakan untuk TeamOur | Mengirim email tanpa domain sendiri |
| `GMAIL_APP_PASSWORD` | Buka [Keamanan Akun Google](https://myaccount.google.com/security), aktifkan Verifikasi 2 Langkah, lalu buat [sandi aplikasi](https://myaccount.google.com/apppasswords) bernama TeamOur. Isi 16 karakter dari Google langsung di Vercel. | Verifikasi, ganti email, pemulihan dan undangan |
| `DATTIO_API_KEY` | Di [akun Dattio](https://dattioai.com/akun) ikuti petunjuk penyedia untuk mencabut kunci yang pernah dibagikan dan memperoleh kunci pengganti. Jika kontrol pencabutan tidak tersedia, minta bantuan penyedia melalui [situs resminya](https://dattioai.com/). | AI daring untuk pengguna terverifikasi. Asisten lokal dapat dipakai sambil menunggu. |
| `CRON_SECRET` | Gunakan pembuat sandi di pengelola kata sandi Anda untuk membuat 32 karakter acak atau lebih. Masukkan hasilnya hanya di Vercel. Jangan gunakan sandi akun atau kunci Dattio. | Cadangan terjadwal meski tim tidak aktif. Vercel mengirim otorisasi otomatis. |

Setelah kolom di atas tersimpan, klik **Redeploy** satu kali pada versi Production terbaru. Jangan menaruh awalan `VITE_` pada rahasia. [Cara Vercel menangani nilai sensitif](https://vercel.com/docs/environment-variables/sensitive-environment-variables).

### C. Pengaturan tambahan yang sudah memiliki nilai bawaan

Untuk pemakaian pertama, biarkan bagian ini kosong. Pengaturan berikut hanya perlu diisi jika ingin mengubah perilaku aplikasi. Tiap perubahan di Vercel memerlukan penerbitan ulang.

| Nama | Bawaan dan cara memilih |
| --- | --- |
| `TEAMOUR_DB_POOL_MAX` | `6` koneksi PostgreSQL per instans aplikasi. Rentang 1 sampai 20. Angka ini bukan jumlah pengguna. Mulai dari 6 dan gunakan koneksi pooled. Jangan mengisinya dengan 500. |
| `TEAMOUR_SIGNUPS_PER_HOUR` | `60` pembuatan ruang baru per alamat jaringan per jam. Angka `0` menjeda pembuatan ruang baru sambil mempertahankan login dan aktivasi undangan. Angka 1 sampai 2000 mengatur batas per jam. Untuk acara dengan satu Wi-Fi, undang peserta lebih dulu. |
| `TEAMOUR_CHAT_PER_ACCOUNT` | `60` permintaan AI per akun per hari. Gunakan bilangan bulat 1 sampai 1000000. |
| `TEAMOUR_CHAT_PER_SERVER` | `600` permintaan AI per hari untuk seluruh situs. Angka ini tidak menjamin 600 jawaban sukses. Sebagian permintaan yang sudah masuk proses bisa memakai jatah meski layanan gagal. Sesuaikan dengan anggaran dan kuota penyedia sebelum menaikkannya. |
| `TEAMOUR_SETUP_CODE` | Kosong untuk pendaftaran publik dan ruang privat. Hanya untuk skenario satu tim, gunakan kode acak rahasia 16 sampai 128 karakter sebelum membuat ruang pertama. Setelah ada ruang, pembuatan ruang lain ditutup. |
| `TEAMOUR_ORIGIN` | Kosong saat pemasangan pertama. Setelah alamat stabil, boleh diisi satu alamat HTTPS produksi tanpa garis miring akhir. Uji lagi login, tautan email dan jadwal karena alamat selain yang dipilih akan ditolak. |
| `TEAMOUR_ALLOW_PREVIEW` | Kosong. Hanya di lingkungan **Preview** dengan database uji terpisah, nilai `1` mengizinkan uji pratinjau. Jangan menyambungkan pratinjau ke data asli. |
| `TEAMOUR_PUSH_PUBLIC`, `TEAMOUR_PUSH_PRIVATE`, `TEAMOUR_PUSH_CONTACT` | Biarkan kosong. Kunci notifikasi otomatis dibuat dan dipertahankan di Neon. Bila operator sudah memiliki pasangan VAPID, masukkan keduanya sekaligus dan isi kontak berupa alamat HTTPS atau `mailto:` yang sah. |
| `RESEND_API_KEY` dan `TEAMOUR_MAIL_FROM` | Opsi transaksional ketika memiliki [domain terverifikasi](https://resend.com/docs/dashboard/domains/introduction). Ambil kunci dari [Resend](https://resend.com/api-keys) dan alamat pengirim pada domain itu. Konfigurasi lengkap ini didahulukan dari Gmail. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `TEAMOUR_MAIL_FROM` | Alternatif lain jika memakai penyedia SMTP. Gunakan data penyedia, umumnya port 587 dengan STARTTLS atau 465 dengan TLS. Kosongkan konfigurasi Gmail dan Resend jika memilih SMTP khusus. |

**Khusus peluncuran besar.** [Gmail pribadi bisa membatasi pengiriman di atas 500 email per hari](https://support.google.com/mail/answer/22839?hl=id). Jika 600 penerima masing-masing mendapat satu undangan dan satu email verifikasi, totalnya 1.200 email. Bagikan tautan undangan secara pribadi, lakukan verifikasi bertahap, dan sisakan kuota untuk pemulihan sandi. Untuk pembukaan massal, siapkan layanan transaksional dengan batas pengiriman yang sudah dikonfirmasi. Satu tautan undangan hanya untuk satu penerima. Jangan menaruh tautan undangan di grup terbuka.

### D. Alamat yang dibuka setelah deploy

Ganti `nama-proyek.vercel.app` dengan domain produksi dari Vercel. Kode setelah nama situs bisa langsung ditambahkan di bilah alamat browser.

| Kebutuhan | Contoh format alamat |
| --- | --- |
| Periksa instalasi | `https://nama-proyek.vercel.app/cek-deploy.html` |
| Masuk | `https://nama-proyek.vercel.app/#/login` |
| Daftar sebagai pemilik | `https://nama-proyek.vercel.app/#/daftar` |
| Cek konfigurasi tanpa data akun | `https://nama-proyek.vercel.app/api/config` |
| Cek kesehatan layanan | `https://nama-proyek.vercel.app/api/health` |
| Aktivasi anggota dan pemulihan sandi | Gunakan tautan pribadi yang diterbitkan aplikasi. Jangan mengetik sendiri token atau menyalinnya ke panduan. |
| Cadangan terjadwal | Otomatis melalui `/api/backup` pada jadwal `0 20 * * *`, sekitar pukul 03.00 WIB hari berikutnya. Periksa log Cron Jobs. Membuka alamat ini langsung tanpa otorisasi menghasilkan penolakan. |

Pada halaman pemeriksaan, tombol **Salin hasil** menyalin waktu dan status pemeriksaan. Anda boleh membagikan hasil status itu untuk meminta bantuan. Tidak ada nilai variabel atau data akun di dalamnya.

## Sebelum memulai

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
2. Buka [Sandi aplikasi Google](https://myaccount.google.com/apppasswords). Beri nama `TeamOur`, klik **Buat**, lalu masukkan sandi aplikasi 16 karakter yang muncul langsung pada langkah berikutnya. [Ketentuan sandi aplikasi Google](https://support.google.com/accounts/answer/185833?hl=id).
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
3. **Cara termudah.** Tambahkan `/cek-deploy.html` sesudah nama situs, misalnya `https://nama-proyek.vercel.app/cek-deploy.html`. Tekan **Enter**. Tunggu sampai baris **Neon PostgreSQL** menunjukkan **Terhubung**. Jika terlihat **Perlu diperiksa**, ikuti petunjuk di sana. Klik **Periksa lagi** setelah memperbaikinya. Bila ada baris **Koneksi Neon**, pilih koneksi yang menampilkan **Pooled**. Catat **Waktu respons** sebagai pengamatan pertama dari perangkat Anda. Untuk kombinasi ruang privat dan pendaftaran umum, cari **Pendaftaran → Terbuka**. Klik **Buka aplikasi** di kanan atas. Halaman ini tidak memakai kuota AI dan tidak menampilkan sandi.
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

**Keterangan penting.** Status **Diatur** atau **Kunci terpasang** menunjukkan pengaturan terbaca. Pengiriman email, jawaban AI dan izin notifikasi perlu dicoba dengan akun Anda. Untuk ruang ini, pemilik yang telah memverifikasi email juga dapat mengelola tiket bantuan dari ruang miliknya. Ia tidak mempunyai akses ke ruang milik orang lain. Sesi berlangsung maksimal 8 jam. Satu akun dapat memiliki 10 sesi sekaligus. Saat Anda masuk lagi setelah batas tersebut tercapai, sesi yang paling awal kedaluwarsa akan ditutup. Saat halaman terlihat, pembaruan diperiksa setiap 12 sampai 15 detik setelah pemeriksaan sebelumnya selesai. Bila perubahan terjadi bersamaan, muat versi terbaru sebelum menyimpan ulang.

Di Vercel, batasi satu pengiriman perubahan ruang hingga 4 MiB termasuk data yang sudah ada, teks dan lampiran yang dikodekan. Pesan AI beserta lampiran dibatasi 2,5 MiB per pengiriman. Untuk dokumen besar pakai tautan dengan izin yang dibatasi ke tim. [Batas permintaan fungsi Vercel](https://vercel.com/docs/functions/limitations).

| Yang terlihat | Yang perlu diperiksa |
| --- | --- |
| Kendala 409 saat menyimpan | Orang lain mungkin sudah menyimpan perubahan. Klik **Periksa**, amankan salinan isian Anda, muat versi terbaru, lalu terapkan kembali perubahan yang masih diperlukan. |
| Kode 429 atau 503 | Tunggu pemulihan koneksi. Hindari menekan tombol berulang kali. Jika banyak orang mengalaminya, batasi pembukaan akses sesuai bagian 8. |
| Build gagal atau `/api/config` menampilkan halaman web atau 404 | Di **Deployments**, buka versi terkait → **Build Logs**. Periksa kesalahan pertama, cabang `main`, folder paling atas, `vercel.json` dan `npm run build:vercel`. Gunakan **Create Deployment** bila kode masih lama. |
| Diminta masuk Vercel atau `preview_disabled` | Buka domain **Production**. Jika perlu, tinjau [Standard Protection](https://vercel.com/docs/deployment-protection#standard-protection) agar domain produksi dapat dibuka publik dan pratinjau tetap terlindungi. |
| `database_missing` | Periksa sambungan Neon ke proyek yang benar, `DATABASE_URL` tanpa awalan dan lingkungan **Production**. Klik **Redeploy**. |
| `database_unavailable` | Cek status dan batas paket Neon. Di **Storage → nama database → Open in Neon → Connect**, periksa cabang produksi, database, peran dan autentikasi dengan kata sandi. [Detail koneksi Neon](https://neon.com/docs/connect/connect-from-any-app). Jangan hapus database. |
| `settings`, `setup_code` atau tombol **Daftar** hilang | Periksa alamat yang dibuka. Untuk pola publik di panduan ini, kosongkan `TEAMOUR_SETUP_CODE` dan gunakan `TEAMOUR_ORIGIN` hanya bila sengaja membatasi domain. Terbitkan ulang. |
| Pendaftaran tertutup | Periksa `TEAMOUR_SIGNUPS_PER_HOUR`. Nilai `0` menjeda pembuatan ruang baru. Periksa juga `TEAMOUR_SETUP_CODE` bila Anda hanya menginginkan satu ruang. |
| Peringatan koneksi langsung | Pilih koneksi **Pooled** dari Neon. Perbarui koneksi produksi yang terhubung ke proyek, terbitkan ulang lalu periksa kembali. Hindari mengubah alamat koneksi dengan mengetik sendiri. |
| Email belum tiba atau pilihan sandi aplikasi tidak ada | Pastikan `mail` bernilai `true`, periksa spam dan tunggu satu menit sebelum meminta ulang. Pemulihan memerlukan akun aktif terverifikasi. [Google membatasi sandi aplikasi pada sebagian akun](https://support.google.com/accounts/answer/185833?hl=id). Jika sandi utama Gmail diganti, buat sandi aplikasi baru, perbarui Vercel dan klik **Redeploy**. |
| AI daring belum menjawab | Periksa verifikasi pengguna, `chat` pada health, kuota penyedia dan kunci pengganti di Vercel. Gunakan **Lokal** selama pemeriksaan. |

Saat meminta bantuan, sertakan nama langkah, status, waktu dan nilai `issue` saja. Rahasiakan isi variabel, tautan akun, kuki serta data anggota.

## 8. Sebelum membuka akses untuk lebih dari 500 orang

### Yang sudah diukur

Uji lokal menggunakan PostgreSQL 18.1 terpisah, enam koneksi database, 30 ruang berisi 20 akun per ruang dan 24 tugas per ruang. Ada 600 sesi yang sudah masuk. Angka di bawah merupakan satu pengukuran pada komputer pengembangan. Waktu p95 berarti setidaknya 95% permintaan pada tahap tersebut selesai dalam waktu itu atau kurang.

| Uji | Hasil lokal |
| --- | --- |
| Cek tanpa perubahan, 3 gelombang masing-masing 600 sesi | 1.800 berhasil, p95 sekitar 290 ms |
| Baca perubahan, 600 sesi bersama | 600 berhasil, p95 sekitar 986 ms |
| Empat penyunting menyimpan versi yang sama di setiap ruang | 30 simpan berhasil, 90 respons 409 mencegah penimpaan, p95 sekitar 480 ms |
| Satu penyunting per ruang memuat data baru dan menyimpan ulang | 30 berhasil, hasil sebelumnya tetap tersimpan |
| Seluruh gelombang uji, tidak termasuk satu permintaan pemanasan | 4.050 permintaan terukur, 3.960 berhasil, 90 konflik sesuai skenario, tanpa kegagalan lain |

Dalam uji terpisah, seluruh 600 sesi membuka satu ruang dengan 24 tugas. Dari 3.789 permintaan, 3.786 berhasil. Tiga konflik muncul sesuai skenario empat orang menyunting versi yang sama. Tidak ada kegagalan lain. Waktu p95 pemeriksaan tanpa perubahan adalah 379 ms dan pembacaan perubahan baru sekitar 3,18 detik. Untuk ruang besar, perhatikan waktu memuat ulang ketika banyak orang menerima pembaruan sekaligus.

Dalam kedua uji, sesi disiapkan langsung. Pengukuran belum mencakup 600 login atau 600 penyunting yang menyimpan sekaligus, unggahan besar, ketahanan berjam-jam, biaya, jaringan internet, Gmail, AI atau infrastruktur Vercel dan Neon produksi. Jika tim teknis perlu mengulang, jalankan `npm run test:load` pada komputer pengembangan untuk PGlite atau `npm run test:load -- --postgres` pada Windows yang memiliki biner PostgreSQL 18. Tambahkan `--one-room` di akhir perintah PostgreSQL untuk mengukur 600 akun dalam satu ruang. Pengujian ini hanya berjalan lokal. Anda boleh melewatinya saat deploy.

### Cara membuka akses bertahap

1. Siapkan satu database uji terpisah untuk pengujian awal. Jangan mengisi Preview dengan rahasia Production. Pilih wilayah Vercel dan Neon yang berdekatan. Periksa batas pemakaian, anggaran dan [ketentuan paket Vercel](https://vercel.com/docs/limits/fair-use-guidelines).
2. Buka [Vercel Observability](https://vercel.com/docs/observability) melalui dasbor proyek. Periksa waktu respons, jumlah permintaan, fungsi yang gagal dan kode 429, 500 atau 503. Buka [pemantauan Neon](https://neon.com/docs/introduction/monitoring) untuk melihat koneksi, komputasi dan penyimpanan. Aktifkan peringatan biaya sesuai paket Anda.
3. Gunakan anggota penguji dengan data rekaan. Mulai dengan gelombang 10, 50, 100, 300 lalu 600 orang. Awali satu ruang kecil, kemudian beberapa ruang, dan uji terpisah satu ruang dengan jumlah anggota sebesar tim tersibuk. Jangan membuat ratusan akun palsu di situs utama. Amati setiap tingkat setidaknya 15 menit, lalu uji sesi panjang pada beban yang diperkirakan.
4. Uji daftar dan login secara terpisah dari sesi yang sudah berjalan. Satu jaringan bisa dipakai satu kampus. Batas bawaan pendaftaran publik adalah 60 ruang baru per alamat jaringan per jam. Pemilik boleh menyiapkan tim sebelumnya dan mengundang anggotanya. Pengaktifan lewat undangan tetap bisa dilakukan selama pembuatan ruang baru dijeda. Selain itu, layanan akun membatasi 900 permintaan per menit dari satu alamat jaringan. Untuk setiap alamat email, batasnya 12 percobaan masuk, 6 pendaftaran dan 3 permintaan pemulihan per menit.
5. Ukur beban sebenarnya. Sebagai gambaran, 600 sesi terlihat dan aktif dengan interval 12 sampai 15 detik menghasilkan kira-kira 40 sampai 50 pemeriksaan per detik jika waktu respons diabaikan. Pembukaan halaman, penyimpanan tugas, pengiriman bukti, email dan AI menambah beban. Tab yang tersembunyi atau perangkat luring berhenti memeriksa. Permintaan yang gagal diberi jeda lebih lama. Penyimpanan gagal tidak diulang diam-diam.
6. Gunakan batas awal berikut sebagai usulan operasional. Tunda gelombang baru bila kegagalan 5xx mencapai 1% dalam lima menit, respons p95 pemeriksaan melebihi dua detik terus-menerus selama lima menit, atau penolakan 429 banyak dialami pengguna normal. Bila data hilang atau ruang tertukar, hentikan peluncuran, simpan bukti yang sudah disamarkan dan periksa akses terlebih dulu.
7. Saat terjadi benturan versi, simpan draf, muat data terbaru, periksa perbedaannya, baru simpan lagi. Saat jaringan putus, tetap di tab yang sama dan tunggu status sambungan pulih. Unduh salinan perubahan yang belum terkirim bila aplikasi menawarkannya.
8. Untuk lonjakan pendaftaran, atur `TEAMOUR_SIGNUPS_PER_HOUR` ke `0` dan terbitkan ulang bila perlu. Pengguna lama tetap bisa masuk. Untuk lonjakan lain, tinjau [pembatasan lalu lintas Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) pada jalur yang bermasalah. Jangan menerapkan batas login yang rendah ke semua jalur atau semua pengguna satu Wi-Fi.
9. Jika kendala berasal dari versi baru, pilih versi stabil sebelumnya di **Deployments** lalu gunakan [Instant Rollback](https://vercel.com/docs/instant-rollback) bila tersedia di paket Anda. Periksa kembali konfigurasi, login, penyimpanan dan undangan. Mengembalikan versi aplikasi tidak mengembalikan database. Jangan menghapus Neon. Cadangan otomatis berada di database yang sama, jadi simpan ekspor terpisah dan uji pemulihan pada salinan terisolasi.

### Langkah terakhir sebelum membagikan tautan

Buka situs Production di ponsel tanpa akun Vercel. Minta dua penguji mencoba satu proyek bersama. Pastikan akun dari ruang lain tidak melihat proyek itu, anggota yang diundang dapat memuatnya, perubahan tetap ada setelah keluar dan masuk kembali, serta satu verifikasi Gmail, satu pemulihan sandi dan satu pesan AI daring benar-benar berhasil. Bila pengiriman massal diperlukan, konfirmasi kapasitas pengirim sebelum membagikan tautan. Cabut akses uji yang tidak diperlukan lagi.
