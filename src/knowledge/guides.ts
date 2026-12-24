import { cloud } from '../shared'
import { canCreateProject, canManageProject, type Session } from '../model'

export type Guide = {
  id: string
  title: string
  purpose: string
  steps: string[]
  note: string
  action?: string
  keywords: string[]
}

function guide(
  id: string,
  action: string | undefined,
  title: string,
  purpose: string,
  steps: string[],
  note: string,
  phrases: string,
): Guide {
  return { id, action, title, purpose, steps, note, keywords: phrases.split('|') }
}

export function featureGuides({ me, db, canManage, project }: Session, shared: boolean): Guide[] {
  const owner = me.role === 'Owner'
  const manages = canManage && canManageProject(me, project)
  const create = canCreateProject(me, db)
  const archived = 'Ruang ini diarsipkan. Pemilik perlu memulihkannya dari Ruang kerja.'
  const access = db.archived
    ? archived
    : !canManage
      ? 'Sebagai anggota, minta pemilik atau pengelola melakukan perubahan ini.'
      : !manages
        ? 'Di proyek ini Anda hanya sebagai anggota. Hubungi pengelolanya.'
        : ''
  const readOnly = db.archived
    ? archived
    : !project
      ? 'Pilih proyek terlebih dahulu. Jika daftarnya kosong, periksa keanggotaan Anda.'
      : project.status === 'Diarsipkan'
        ? 'Proyek diarsipkan. Pengelola harus memulihkannya lalu memeriksa statusnya.'
        : project.status === 'Ditunda' || project.status === 'Selesai'
          ? 'Proyek sedang ' +
            project.status.toLowerCase() +
            '. Minta pengelola memeriksa statusnya di Ubah proyek.'
          : ''
  const ownerOnly = db.archived
    ? archived
    : owner
      ? ''
      : 'Hanya pemilik ruang yang dapat mengubahnya. Hubungi pemilik ruang.'
  const addMember = shared ? 'Tambah anggota' : 'Tambah anggota lokal'
  const fileLimit = shared ? '2 MB' : '250 KB'

  return [
    guide(
      'start',
      'dashboard',
      'Mulai dari Beranda',
      'Temukan pekerjaan yang perlu ditangani sekarang.',
      [
        'Pilih proyek, lalu buka Tindakan. Gunakan Semua proyek untuk memperluas antrean.',
        'Pilih satu baris untuk membuka tugas atau kiriman. Buka Lengkap untuk melihat panel lain.',
      ],
      'Jika belum ada proyek, buka Proyek. Anggota perlu ditambahkan ke proyek sebelum bisa melihatnya.',
      'beranda|mulai dari mana|mulai pakai|pakai teamour|cara kerja teamour|panduan teamour|halaman utama|antrean tindakan|mode fokus|tampilan lengkap',
    ),
    guide(
      'account',
      'profile',
      'Daftar, masuk dan keluar',
      'Masuk kembali ke ruang yang benar.',
      [
        'Selesaikan atau simpan draf. Dari avatar atau Profil saya, pilih Keluar.',
        shared
          ? cloud
            ? 'Pilih Gabung tim lalu gunakan undangan pemilik. Pilih Masuk dan bergabung jika sudah punya akun atau Daftar dan bergabung untuk akun baru.'
            : 'Untuk akun baru, buka undangan pribadi dan aktifkan akun dengan email yang didaftarkan pemilik.'
          : 'Pilih Daftar. Isi nama, email, kata sandi, dan jenis ruang kerja. Simpan kode pemulihan di tempat aman.',
        'Untuk akun terdaftar, masukkan email dan kata sandi lalu pilih Masuk.',
      ],
      shared
        ? 'Jika tautan sudah dipakai atau kedaluwarsa, minta pemilik menerbitkan pengganti.'
        : 'Gunakan alamat situs, perangkat dan profil peramban yang sama. Akun lokal tidak otomatis tersedia di tempat lain.',
      'daftar akun|buat akun|masuk akun|keluar akun|login|logout|ganti akun|registrasi akun|gabung tim|masuk dan bergabung|daftar dan bergabung|masuk teamour|keluar teamour|buat ruang kerja|masuk kembali',
    ),
    guide(
      'first-task',
      !project && create ? 'create-project' : !access && !readOnly ? 'create-task' : 'projects',
      'Dari ruang kosong ke tugas pertama',
      'Mulai sendiri atau bagi pekerjaan dengan tim.',
      [
        create
          ? 'Di Proyek, pilih Buat proyek. Tentukan hasil, tenggat dan anggota yang terlibat.'
          : 'Minta pengelola memberi akses ke proyek dan menugaskan pekerjaan kepada Anda.',
        create
          ? 'Buka proyek baru Anda, pilih Buat tugas lalu tetapkan pelaksana dan tenggat. Jika bekerja sendiri, gunakan tinjauan mandiri tanpa bukti wajib.'
          : 'Buka Tugas saya dan pilih pekerjaan yang ditugaskan.',
        'Untuk tinjauan terpisah, pilih pelaksana dan peninjau yang berbeda. Kirim bukti lalu minta peninjau memutuskan hasilnya.',
      ],
      (!create && (access || readOnly)) ||
        (shared
          ? 'Periksa aktivasi anggota sebelum penugasan.'
          : 'Pilih profil dari Akun saya untuk bekerja atas nama anggota lokal yang Anda buat.'),
      'memulai proyek pertama|tugas pertama|proyek pertama|mulai sendiri|bekerja sendiri|mulai ruang kosong|penugasan pertama|alur dua peran',
    ),
    guide(
      'password',
      'profile',
      'Kata sandi dan pemulihan',
      'Siapkan cara kembali ke akun Anda.',
      shared
        ? [
            'Periksa Verifikasi email di Profil saya saat layanan email tersedia.',
            'Jika terkunci, gunakan Lupa kata sandi? di halaman masuk dan ikuti tautan pada email terbaru.',
          ]
        : [
            'Di akun pribadi, buka Profil saya lalu Keamanan akun untuk mengganti kata sandi atau membuat kode pemulihan.',
            'Simpan kode terbaru di tempat pribadi. Saat terkunci, pilih Lupa kata sandi? di peramban yang sama.',
          ],
      shared
        ? 'Jika layanan email belum aktif, hubungi pengelola server.'
        : 'Kode berlaku sekali. Data situs yang sudah dihapus tidak dapat dikembalikan dengan kode.',
      'lupa sandi|pemulihan akun|ubah kata sandi|ganti sandi|reset password|kode pemulihan|keamanan akun|verifikasi email',
    ),
    guide(
      'profile',
      'profile',
      'Mengubah profil saya',
      'Perbarui identitas yang terlihat oleh anggota ruang.',
      [
        'Buka Profil saya dan pilih Edit profil.',
        'Sesuaikan nama, foto, deskripsi dan keterampilan. Pisahkan keterampilan dengan koma, lalu pilih Simpan profil.',
      ],
      'Gunakan JPG, PNG atau WebP hingga 5 MB. Untuk mengubah peran atau kapasitas, hubungi pemilik ruang.',
      'profil saya|ubah profil|ubah foto|hapus foto|foto profil|ubah nama|edit bio|keterampilan|avatar|deskripsi diri',
    ),
    guide(
      'preferences',
      'settings',
      'Mengatur tampilan dan halaman awal',
      'Sesuaikan cara membaca dan halaman setelah masuk.',
      [
        'Buka Pengaturan lalu Tampilan. Pilih Clear, Tinted atau Ikuti perangkat.',
        'Buka Keterbacaan dan jarak untuk jenis huruf, ukuran teks dan animasi. Atur Halaman setelah masuk untuk menentukan tujuan awal.',
      ],
      'Jika font pilihan tidak tersedia di perangkat, TeamOur memakai font cadangan. Pulihkan tampilan awal untuk mengatur ulang.',
      'pengaturan|ubah tema|pindah mode|mode gelap|mode terang|ukuran teks|ubah font|perbesar tulisan|tampilan adaptif|halaman awal|halaman setelah masuk|skala dialog|warna tombol|kurangi animasi',
    ),
    guide(
      'glass',
      'settings',
      'Mengatur kaca cair',
      'Sesuaikan pantulan dan kejernihan dengan pratinjau.',
      [
        'Di Tampilan, buka Kaca cair. Pilih warna kaca lalu sesuaikan Blur, Pencahayaan, Kontras dan Kepekatan.',
        'Jika efek tidak terlihat, periksa Kurangi transparansi di Keterbacaan dan jarak serta preferensi perangkat.',
      ],
      'Blur lebih mudah terlihat jika ada isi di belakang panel. Jika teks sulit dibaca, naikkan kepekatan atau kurangi transparansi.',
      'kaca|kaca cair|liquid glass|transparansi|atur blur|kepekatan|pencahayaan|kontras|efek kaca',
    ),
    guide(
      'navigation',
      'settings',
      'Memindahkan menu dan pintasan',
      'Gunakan pilihan navigasi yang sesuai layar.',
      [
        'Pada Tampilan, pilih Menu samping untuk mengatur posisi kiri atau kanan dan label di layar lebar.',
        'Di layar sempit, pilih Menu ponsel untuk arah bukaan dan pintasan ketiga. Gunakan Lainnya di atas untuk menu lain.',
      ],
      'Nama menu ruang kerja dapat diubah untuk akun Anda. Pilih Gunakan nama awal untuk mengembalikan label bawaan.',
      'sidebar|menu samping|menu ponsel|ubah posisi menu|nama menu|pintasan ketiga|bilah bawah|menu hilang|navigasi ponsel',
    ),
    guide(
      'search',
      'search',
      'Mencari dan menyimpan filter',
      'Temukan proyek, anggota, tugas, komentar, bukti atau risiko aktif.',
      [
        'Tekan Ctrl+K atau Cmd+K, atau gunakan ikon cari di bawah pada ponsel.',
        'Tulis kata kunci, periksa Filter dan cakupan, lalu pilih hasil. Gunakan Simpan tampilan untuk pencarian berulang.',
      ],
      'Jika hasil kosong, periksa ejaan dan akses ke proyek. Esc menutup panel. Tab dan Shift+Tab memindahkan fokus.',
      'cari tugas|cari di ruang kerja|pencarian|simpan filter|simpan tampilan|hasil kosong|pintasan keyboard|ctrl k|papan ketik|tidak ditemukan',
    ),
    guide(
      'notifications',
      'notifications',
      'Notifikasi dan pengingat',
      'Temukan pemberitahuan yang menunggu tanggapan.',
      [
        'Pilih lonceng di atas. Periksa Belum dibaca, Ditunda dan Filter lalu Butuh tindakan.',
        'Gunakan Tunda untuk mengingatkan nanti. Di Pengaturan, periksa jenis notifikasi, jam tenang dan ringkasan.',
      ],
      shared
        ? 'Untuk menerima pemberitahuan di luar tab, aktifkan Notifikasi perangkat jika layanan mendukungnya.'
        : 'Buka TeamOur untuk melihat pengingat lokal yang jatuh tempo.',
      'notifikasi|lonceng|pengingat|pemberitahuan|jam tenang|tunda kabar|belum dibaca',
    ),
    guide(
      'workspace',
      'workspace',
      'Mengelola ruang kerja dan akses',
      'Periksa jenis ruang, anggota dan hak pengelolaan.',
      [
        'Buka nama ruang kerja. Pemilik dapat memilih Atur ruang kerja atau Atur pada baris anggota.',
        'Periksa peran, divisi, kapasitas dan akses proyek. Bila ruang diarsipkan, pemilik dapat memulihkannya dari sini.',
      ],
      ownerOnly ||
        'Jenis ruang menentukan contoh. Usaha dan Organisasi tidak memerlukan NIM. Peran ruang berbeda dari fungsi anggota di proyek.',
      'atur ruang kerja|ubah ruang kerja|jenis ruang|arsip ruang kerja|pulihkan ruang kerja|hak akses|ubah peran|ubah divisi|peran anggota|izin pengelola|nim|universitas',
    ),
    guide(
      'invite',
      'workspace',
      'Menambahkan anggota',
      shared ? 'Aktifkan akun sebelum memberikan tugas.' : 'Siapkan anggota di peramban ini.',
      [
        shared && cloud
          ? 'Pemilik memilih Ruang kerja, lalu Tambah anggota. Pilih Undang pengguna TeamOur atau Daftarkan anggota baru. Isi email penerima dan pilih Lanjut ke undangan.'
          : 'Pemilik membuka Ruang kerja, memilih ' + addMember + ', lalu menyimpan data anggota.',
        shared
          ? 'Di Undangan akun, pilih penerima, buat dan salin tautan. Kirim secara pribadi agar penerima dapat bergabung dengan email yang diundang.'
          : 'Buka Beban tim, pilih orangnya dan gunakan Tambahkan ke proyek jika tersedia.',
      ],
      (ownerOnly ? ownerOnly + ' ' : '') +
        (shared
          ? 'Tautan berlaku sekali selama 24 jam. Periksa juga keanggotaan proyek setelah aktivasi.'
          : 'Anggota lokal tidak menerima undangan email. Kerja lintas perangkat memerlukan server tim.'),
      'tambah anggota|undang anggota|tambah teman|undangan akun|tautan undangan|anggota belum aktif|aktifkan akun|tambah anggota lokal|kolaborasi perangkat',
    ),
    guide(
      'membership',
      'team',
      'Anggota belum ada di proyek',
      'Periksa mengapa seseorang tidak muncul saat penugasan.',
      [
        'Di Beban tim, pilih Semua anggota. Cari nama, buka detail dan periksa Proyek dan fungsi anggota.',
        'Pengelola yang berwenang dapat memilih Tambahkan ke proyek. Di server tim, pastikan akun sudah aktif.',
      ],
      access ||
        'Menjadi anggota ruang tidak otomatis memberikan akses ke setiap proyek. Periksa juga pembatasan peran pengelola pada proyek.',
      'anggota proyek|anggota hilang|tambah anggota proyek|anggota tidak muncul|pelaksana tidak muncul|anggota tidak bisa dipilih|akses proyek|fungsi anggota',
    ),
    guide(
      'create-project',
      create ? 'create-project' : 'projects',
      'Membuat proyek',
      'Pilih ruang dan tetapkan tanggung jawab sebelum membagi tugas.',
      [
        'Di Proyek, pilih Buat proyek. Mulai dari awal, gunakan templat atau salin struktur.',
        'Isi nama, jadwal, pengelola, anggota dan tahap. Cek pratinjau lalu pilih Simpan proyek.',
      ],
      db.archived
        ? archived
        : 'Semua anggota aktif dapat membuat proyek. Anda mengelola proyek yang Anda buat dan pimpin. Hanya pemilik yang menambah anggota ruang kerja.',
      'buat proyek|proyek baru|tambah proyek|mulai proyek|salin proyek|templat proyek|tombol buat proyek',
    ),
    guide(
      'project',
      'projects',
      'Menemukan atau membuka kembali proyek',
      'Bedakan proyek yang hilang dari proyek yang hanya dapat dibaca.',
      [
        'Buka Proyek. Kosongkan pencarian, pilih Semua, lalu periksa juga filter Diarsipkan.',
        'Pengelola dapat memilih Pulihkan proyek pada kartu arsip, lalu memeriksa status di Ubah proyek. Gunakan Aktif untuk melanjutkan pekerjaan.',
      ],
      access ||
        'Periksa ruang dan keanggotaan jika proyek tetap tidak terlihat. Status Ditunda dan Selesai membatasi perubahan tugas.',
      'proyek hilang|proyek tidak muncul|proyek tidak bisa diubah|proyek ditunda|ubah proyek|aktifkan proyek|pulihkan proyek|tunda proyek|proyek diarsipkan|buka proyek|proyek hanya baca',
    ),
    guide(
      'create-task',
      manages && !readOnly ? 'create-task' : 'projects',
      'Membuat dan membagikan tugas',
      'Tetapkan hasil, pelaksana dan jadwal yang dapat dikerjakan.',
      [
        'Buka proyek lalu Buat tugas. Isi judul, pelaksana, prioritas, estimasi jam dan tanggal dalam jadwal proyek.',
        'Jika wajib bukti, pilih peninjau lain. Isi syarat penerimaan satu per baris, cek beban lalu simpan tugas.',
      ],
      access ||
        readOnly ||
        'Menambah syarat penerimaan mengaktifkan kewajiban bukti. Pengirim tidak boleh meninjau kirimannya sendiri.',
      'buat tugas|tambah tugas|tugas baru|bagi tugas|tetapkan peninjau|syarat penerimaan|wajib bukti|penugasan',
    ),
    guide(
      'repeat',
      'projects',
      'Menjadwalkan tugas berulang',
      'Buat beberapa kejadian tanpa memasukkan tugas satu per satu.',
      [
        'Saat membuat tugas, buka Pengulangan. Pilih mingguan atau bulanan, lalu isi Berakhir pada.',
        'Atur pengecualian tanggal. Periksa kejadian dan tenggat sebelum menyimpan.',
      ],
      access ||
        readOnly ||
        'Setiap kejadian menjadi tugas terpisah. Saat mengubah jadwal, periksa apakah perubahan berlaku untuk satu atau beberapa kejadian.',
      'tugas berulang|pengulangan|ulang tugas|tugas rutin|seri tugas|pengecualian tanggal|ubah jadwal',
    ),
    guide(
      'dependencies',
      'intelligence',
      'Memeriksa ketergantungan dan subtugas',
      'Cari prasyarat yang masih menahan pekerjaan.',
      [
        'Di Pusat analisis, buka Ketergantungan. Ikuti rantai sampai ke tugas yang belum terverifikasi.',
        'Di proyek, buka tugas untuk memeriksa prasyarat dan Tugas induk. Verifikasi seluruh subtugas sebelum mengirim bukti induk.',
      ],
      readOnly ||
        'Subtugas hanya satu tingkat. Selesainya hambatan belum tentu membuka tugas lanjutan karena prasyarat masih perlu diverifikasi.',
      'ketergantungan|dependensi|prasyarat|subtugas|tugas induk|tugas lanjutan|tugas terkunci|rantai tugas|tugas menunggu',
    ),
    guide(
      'board',
      'projects',
      'Memindahkan kartu di papan',
      'Perbarui status tanpa harus menyeret kartu.',
      [
        'Buka Proyek, pilih proyek lalu Papan. Gunakan tab status di layar sempit.',
        'Buka kartu dan pilih Pindahkan. Untuk mencari kartu yang hilang, periksa filter dan tampilan tersimpan.',
      ],
      readOnly ||
        'Periksa pelaksana dan ketergantungan. Tugas Ditinjau atau Terverifikasi terkunci. Kirim bukti untuk berpindah ke Ditinjau.',
      'papan|kanban|pindah kartu|pindah tugas|ubah status tugas|geser kartu|seret kartu|filter papan|kartu tugas',
    ),
    guide(
      'bulk',
      'projects',
      'Mengubah beberapa tugas atau memulihkan pembatalan',
      'Periksa dampak sebelum mengubah pelaksana atau prioritas.',
      [
        'Di Papan, pilih Ubah beberapa tugas. Pilih tugas dan perubahan, lalu Pratinjau perubahan.',
        'Cek beban penerima dan tugas yang dilewati. Untuk menghentikan satu tugas, pilih Batalkan tugas di detail dan isi alasan. Buka Tugas dibatalkan di papan untuk memulihkannya.',
      ],
      access || readOnly || 'Periksa pelaksana, jadwal dan prasyarat setelah pemulihan.',
      'beberapa tugas|tugas massal|pulihkan tugas|tugas dibatalkan|tugas terhapus|ubah prioritas|batalkan tugas|hapus tugas',
    ),
    guide(
      'my-day',
      'my-tasks',
      'Merencanakan pekerjaan hari ini',
      'Pilih tugas yang benar-benar muat dalam waktu Anda.',
      [
        'Di Tugas saya, periksa tugas siap dikerjakan, estimasi sisa jam dan tanggal mulai pada Terjadwal.',
        'Buka Susun rencana pribadi, pilih tugas sesuai waktu yang ada, lalu Simpan rencana.',
      ],
      shared
        ? 'Aktifkan Sinkronkan rencana pribadi jika dibutuhkan. Estimasi pribadi tetap di perangkat ini.'
        : 'Rencana pribadi membantu mengurutkan pekerjaan dan tidak mengubah tenggat proyek.',
      'tugas saya|susun rencana|rencana pribadi|rencana harian|tugas terjadwal|tugas hari ini|tugas tidak muncul|mulai tugas',
    ),
    guide(
      'progress',
      'my-tasks',
      'Memperbarui progres dan menuntaskan tugas',
      'Pisahkan pekerjaan yang sudah dikerjakan dari hasil yang sudah disetujui.',
      [
        'Buka tugas di Tugas saya, sesuaikan Progres tugas lalu pilih Simpan progres.',
        'Jika bukti wajib atau ada permintaan revisi, kirim hasil ke peninjau. Untuk tugas tanpa kewajiban itu, gunakan pilihan selesai jika tersedia.',
      ],
      readOnly ||
        'Progres 100% dapat tetap menunggu persetujuan. Periksa subtugas, hambatan dan prasyarat yang belum terverifikasi.',
      'progres tugas|ubah progres|simpan progres|progres 100|tugas 100|100 belum selesai|tugas terverifikasi|tugas belum selesai|selesai tugas|tugas selesai|tutup tugas',
    ),
    guide(
      'blocker',
      'my-tasks',
      'Melaporkan dan menyelesaikan hambatan',
      'Jelaskan apa yang tertahan dan bantuan yang diperlukan.',
      [
        'Buka tugas, pilih Laporkan hambatan, isi kendala dan simpan. Gunakan Pertanyaan untuk menyebut rekan terkait.',
        'Begitu masalah teratasi, pilih Selesaikan hambatan jika tersedia. Perbarui progres dan selesaikan proses verifikasi.',
      ],
      readOnly ||
        'Jika tugas masih tertahan, buka Pusat analisis dan periksa ketergantungan yang belum terverifikasi.',
      'lapor hambatan|selesai hambatan|atasi hambatan|tugas terhambat|kendala tugas|hambatan tugas|tugas macet',
    ),
    guide(
      'comments',
      'my-tasks',
      'Berdiskusi tentang tugas',
      'Simpan pertanyaan dan keputusan dekat dengan pekerjaan terkait.',
      [
        'Buka detail tugas, tulis Pertanyaan dan pilih anggota yang perlu disebut.',
        'Setelah ada jawaban, gunakan Tandai terjawab. Salin tautan untuk merujuk langsung ke catatan.',
      ],
      readOnly ||
        'Pengelola dapat mencatat Keputusan. Untuk membahas satu bukti tertentu, gunakan Catatan versi pada kiriman itu.',
      'komentar|catatan tugas|diskusi tugas|sebut anggota|mention|tandai terjawab|pertanyaan tugas|catat keputusan|tautan komentar',
    ),
    guide(
      'evidence',
      'my-tasks',
      'Mengirim bukti tugas',
      'Ajukan hasil untuk diperiksa peninjau.',
      [
        'Sebagai pelaksana, buka tugas lalu Kirim bukti. Cocokkan hasil dengan syarat penerimaan dan isi deskripsinya.',
        'Tambahkan tautan HTTPS atau hingga tiga lampiran PNG, JPG, WebP atau PDF dengan batas gabungan ' +
          fileLimit +
          '. Tunggu tanda Siap dikirim. Jika tautan revisi sama, periksa isi versi terbaru sebelum mengirim.',
      ],
      readOnly ||
        'Jika terkunci, periksa hambatan, prasyarat, subtugas dan peninjau. Saat Ditinjau, tunggu keputusan sebelum mengirim lagi.',
      'kirim bukti|unggah bukti|lampiran bukti|bukti tugas|ukuran bukti|tombol kirim bukti|kirim hasil|bukti gagal|ajukan bukti',
    ),
    guide(
      'review',
      'evidence',
      'Meninjau dan menyetujui bukti',
      'Berikan keputusan pada versi yang tepat.',
      [
        'Buka Bukti lalu Menunggu. Cocokkan versi terbaru, pengirim dan semua syarat penerimaan.',
        'Pilih Setujui bukti. Periksa perubahan progres dan pekerjaan yang masih menunggu. Pilih Konfirmasi persetujuan jika sudah tepat, atau Batal untuk memeriksa lagi.',
        'Untuk meminta perubahan, pilih Minta revisi. Jelaskan bagian yang harus diperbaiki lalu pilih Kirim revisi.',
      ],
      access ||
        readOnly ||
        'Hanya peninjau aktif yang berwenang dan berbeda dari pengirim serta pelaksana dapat memberi keputusan. Periksa pengalihan peninjau.',
      'bukti|setujui bukti|tinjau bukti|verifikasi bukti|minta revisi|bukti menunggu|tolak bukti|konfirmasi persetujuan|tombol setujui|antrian bukti|dampak persetujuan|pratinjau keputusan',
    ),
    guide(
      'revision',
      'my-tasks',
      'Menindaklanjuti revisi',
      'Perbaiki hasil tanpa menghapus catatan versi lama.',
      [
        'Buka tugas Perlu revisi dan baca alasan serta Catatan versi. Gunakan Atur waktu revisi untuk memperbarui sisa jam.',
        'Perbaiki hasil lalu pilih Kirim ulang bukti. Di Bukti, buka Perubahan sejak versi untuk memeriksa catatan, syarat, tautan, dan lampiran. Pilih Bandingkan versi untuk melihat kedua kiriman.',
      ],
      readOnly ||
        'Saat bukti dikirim ulang, estimasi revisi dibersihkan. Estimasi awal dan progres tetap tercatat.',
      'perlu revisi|perbaiki bukti|kirim ulang bukti|revisi bukti|jam revisi|waktu revisi|bandingkan versi|catatan versi|perubahan sejak versi|beda lampiran',
    ),
    guide(
      'delegate',
      'evidence',
      'Mengalihkan tinjauan',
      'Tentukan siapa yang berwenang ketika peninjau berhalangan.',
      [
        'Buka bukti yang menunggu. Pilih Alihkan tinjauan jika tersedia.',
        'Pilih Sementara untuk versi ini atau Ganti peninjau tugas. Isi pengganti, tenggat dan alasan, lalu Simpan pengalihan.',
      ],
      access ||
        readOnly ||
        'Pengalihan sementara berakhir setelah tanggal pilihan atau saat versi baru masuk.',
      'alih tinjauan|delegasi|ganti peninjau|peninjau berhalangan|peninjau cuti|pengalihan peninjau',
    ),
    guide(
      'correct',
      'evidence',
      'Mengoreksi persetujuan',
      'Tinjau dampak jika bukti disetujui secara keliru.',
      [
        'Peninjau yang menyetujui membuka versi terakhir di Bukti. Pilih Koreksi persetujuan bila tersedia.',
        'Isi alasan, pilih Tinjau koreksi, periksa dampak, lalu Konfirmasi koreksi. Tugas kembali ke Perlu revisi.',
      ],
      access ||
        readOnly ||
        'Periksa apakah peninjau masih bertugas dan pekerjaan terkait masih mengizinkan koreksi. Keputusan lama tetap tercatat.',
      'koreksi persetujuan|salah setujui|batalkan persetujuan|salah verifikasi|koreksi bukti',
    ),
    guide(
      'capacity',
      'team',
      'Membaca dan menyeimbangkan beban tim',
      'Periksa jam tersedia sebelum memindahkan pekerjaan.',
      [
        'Di Beban tim, pilih periode dan cakupan. Bandingkan sisa jam pekerjaan dengan kapasitas anggota di semua proyek aktif.',
        'Buka anggota lalu Simulasi alih tugas jika tersedia. Pilih tugas dan penerima. Cek jadwal hingga tenggat sebelum memilih Alihkan tugas.',
      ],
      access ||
        readOnly ||
        'Beban di atas 100% berarti jam yang dibutuhkan melebihi kapasitas. Lengkapi jam revisi dan ketersediaan sebelum menyimpulkan.',
      'beban tim|beban kerja|kelebihan beban|beban berlebih|seimbangkan beban|alih tugas|simulasi alih tugas|ganti pelaksana|kapasitas tim|atur kapasitas|kapasitas anggota|ketersediaan anggota|jam kerja',
    ),
    guide(
      'leave',
      'workspace',
      'Mengatur cuti atau jam khusus',
      'Perbarui ketersediaan tanpa mengabaikan pekerjaan yang menunggu.',
      owner
        ? [
            'Di Ruang kerja, buka jadwal dan pilih Atur jam saya untuk mengubah waktu Anda.',
            'Untuk permintaan anggota, periksa pengajuan, konflik penugasan dan tenggat. Tentukan pengganti jika diperlukan sebelum menyetujui.',
          ]
        : [
            'Di Ruang kerja, buka jadwal lalu Ajukan cuti atau jam khusus.',
            'Tentukan rentang dan hari yang diajukan. Isi 0 jam untuk cuti, lalu Ajukan jadwal.',
          ],
      db.archived
        ? archived
        : 'Perubahan kapasitas dari pengajuan baru berlaku setelah disetujui pemilik.',
      'cuti|jam khusus|atur jadwal|atur jam|ajukan jadwal|jadwal pribadi|izin libur|pengajuan jadwal',
    ),
    guide(
      'coordinator',
      'workspace',
      'Mengganti koordinator proyek',
      'Pastikan tugas, tinjauan dan risiko memiliki penanggung jawab selama transisi.',
      [
        'Di Ruang kerja, buka jadwal dan pilih Serah terima koordinator jika tersedia.',
        'Pilih proyek, pengelola aktif pengganti dan tanggal efektif. Cek tugas terkait lalu ajukan.',
      ],
      access ||
        readOnly ||
        'Pengganti perlu memeriksa pembagian kerja dan janji tinjauan risiko sebelum menerima.',
      'serah terima koordinator|ganti koordinator|ganti pengelola proyek|alih koordinator|koordinator baru',
    ),
    guide(
      'risk',
      'risks',
      'Menangani risiko',
      'Temukan penyebab dan bandingkan pengaruh pilihan pemulihan.',
      [
        'Di Risiko, pilih kasus dan baca Kenapa muncul. Periksa tugas terkait serta pekerjaan yang terdampak.',
        'Pengelola dapat menjadwalkan tinjauan atau meminta saran pemulihan. Bandingkan jam, tenggat dan aturan bukti sebelum menyetujui tindakan.',
      ],
      access ||
        readOnly ||
        'Risiko selesai ketika pemicunya hilang. Jika tindakan sudah selesai tetapi risiko masih aktif, periksa kembali penyebabnya.',
      'tangani risiko|atasi risiko|risiko proyek|konfirmasi risiko|risiko tinggi|jadwal tinjauan|pemulihan risiko|saran pemulihan|risiko muncul',
    ),
    guide(
      'analytics',
      'intelligence',
      'Memahami kesehatan proyek',
      'Baca progres terverifikasi bersama target dan indikator risiko.',
      [
        'Pilih proyek. Bandingkan tugas utama yang terverifikasi dengan semua tugas utama. Subtugas tidak dihitung dua kali.',
        'Di Pusat analisis, periksa Ringkasan pekan dan Ketergantungan untuk menemukan pekerjaan yang saling menunggu.',
      ],
      'Kesehatan mempertimbangkan target, tenggat, beban, bukti dan aktivitas. Faktor tanpa data tidak diberi nilai nol.',
      'pusat analisis|skor kesehatan|kesehatan proyek|hitung progres|progres proyek|target proyek|ringkasan pekan|skor proyek',
    ),
    guide(
      'activity',
      'activity',
      'Menelusuri riwayat aktivitas',
      'Temukan waktu dan pelaku perubahan yang tercatat.',
      [
        'Buka Aktivitas lalu pilih proyek, rentang tanggal dan jenis kegiatan.',
        'Jika hasil kosong, perluas periode dan hapus filter. Dari grafik Beranda, pilih tanggal untuk membuka kegiatan hari itu.',
      ],
      'Jumlah kegiatan tidak sama dengan jumlah hasil yang terverifikasi.',
      'aktivitas|riwayat perubahan|riwayat kerja|grafik aktivitas|siapa mengubah|log aktivitas',
    ),
    guide(
      'plan',
      'reports',
      'Membandingkan rencana dan realisasi',
      'Lacak pergeseran jadwal dan penanggung jawab dari versi awal.',
      [
        'Di Laporan, buka Rencana awal. Pengelola dapat menulis dasar rencana lalu Simpan rencana awal.',
        'Setelah ada perubahan, buka Versi rencana dan Catat versi baru dengan alasannya. Periksa perbandingan di Portofolio.',
      ],
      access ||
        'Perbandingan membutuhkan versi yang sudah dicatat. Pilih periode yang mencakup waktu pencatatan.',
      'rencana awal|versi rencana|bandingkan rencana|portofolio|selisih jadwal|catat versi|realisasi proyek',
    ),
    guide(
      'report',
      'reports',
      'Mencetak laporan dan mengunduh data',
      'Periksa cakupan sebelum membagikan laporan.',
      [
        'Pilih proyek di Laporan. Untuk PDF, buka Ekspor dan bagikan lalu Cetak PDF internal.',
        'Periksa pratinjau dan pilih Lanjutkan ke cetak. Untuk perbandingan versi lintas proyek, buka Portofolio lalu Unduh perubahan CSV.',
      ],
      'Laporan internal memuat data kerja tim. Untuk mengirim hasil terpilih, gunakan Serah terima klien bila Anda pengelola.',
      'laporan|cetak laporan|unduh laporan|ekspor laporan|cetak pdf|unduh csv|ekspor csv',
    ),
    guide(
      'timing',
      'reports',
      'Memeriksa waktu tinjauan',
      'Temukan keputusan yang masih ditunggu dan versi bukti yang mendasarinya.',
      [
        'Buka Laporan, pilih proyek dan Waktu tinjauan.',
        'Jika ada tugas yang tinggal menunggu keputusan, buka Simulasi giliran. Pilih Tenggat atau Jumlah tugas, lalu batas satu sampai tiga bukti. Uji alternatif untuk melihat akibat satu bukti perlu revisi.',
        'Jika ada bagian Menunggu beberapa keputusan, buka untuk melihat tugas yang memerlukan persetujuan beberapa bukti. Pilih setiap bukti untuk membuka versinya.',
        'Bandingkan antrean aktif dengan riwayat keputusan. Pilih baris bukti untuk melihat versi terkait.',
      ],
      'Median mengukur waktu kalender antara pengiriman dan keputusan pertama. Angka ini tidak mengukur jam kerja yang hilang.',
      'waktu tinjauan|median tinjauan|lama tinjauan|antrean tinjauan|riwayat keputusan|menunggu beberapa keputusan|persetujuan bersama|simulasi giliran|uji alternatif|prioritas bukti',
    ),
    guide(
      'shift',
      'reports',
      'Meneruskan pekerjaan antar giliran',
      'Catat agenda terdekat dan keputusan terakhir untuk rekan berikutnya.',
      [
        'Di Laporan, buka Evaluasi, ketepatan waktu dan rapat lalu Rapat tim.',
        'Periksa periode, buka Ringkasan pergantian giliran, cek tenggat dan penanggung jawab lalu salin.',
      ],
      'Menyalin tidak menutup rapat atau mengirim pesan. Bagikan sendiri kepada penerima yang berwenang.',
      'rapat tim|serah terima giliran|pergantian giliran|ringkasan giliran|ganti shift|agenda rapat',
    ),
    guide(
      'delivery',
      'reports',
      'Menyerahkan hasil kepada klien',
      'Bagikan hanya hasil terpilih yang sudah disetujui.',
      [
        'Pengelola membuka Laporan, Ekspor dan bagikan lalu Serah terima klien. Pilih hasil dan periksa pratinjau serta izin tautannya.',
        'Unduh HTML dan kirim sendiri kepada klien. Pilih Catat sudah dikirim. Setelah ada konfirmasi klien, buka Catat penerimaan.',
      ],
      access || 'Mengunduh dokumen tidak otomatis mengirimnya atau membuktikan klien sudah menerimanya.',
      'serah terima klien|kirim klien|hasil klien|penerimaan klien|kirim ke pelanggan|serah terima hasil|unduh html',
    ),
    guide(
      'closure',
      'projects',
      'Menyelesaikan dan mengarsipkan proyek',
      'Tutup pekerjaan setelah seluruh hasil diperiksa.',
      [
        'Pastikan seluruh tugas terverifikasi. Di Ubah proyek, pilih Selesai lalu simpan.',
        'Catat hasil, pelajaran dan tindak lanjut di Evaluasi proyek dalam Laporan. Kembali ke menu kartu proyek lalu pilih Arsipkan proyek.',
      ],
      access ||
        'Centang penyimpanan struktur sebagai templat saat evaluasi jika akan dipakai kembali. Bukti, komentar dan progres lama tidak disalin.',
      'selesai proyek|tutup proyek|arsip proyek|evaluasi proyek|templat evaluasi',
    ),
    guide(
      'draft',
      'settings',
      'Memulihkan draf dan menangani konflik',
      'Amankan isian sebelum memuat data yang lebih baru.',
      [
        'Pertahankan tab saat ini. Di Pengaturan, periksa Perubahan belum tersimpan lalu pilih Lanjutkan atau Buka tugas bila tersedia.',
        shared
          ? 'Jika sinkronisasi belum pasti, buka Periksa sinkronisasi lalu Periksa data terbaru. Unduh perubahan sebelum menutup tab.'
          : 'Jika gagal menyimpan, gunakan Unduh isian saat tersedia. Bandingkan kolom yang bentrok sebelum menyimpan ulang.',
      ],
      'Draf hanya tersedia di tab asal. Hindari membersihkan data situs sebelum memiliki salinan.',
      'draf|gagal simpan|belum tersimpan|perubahan hilang|konflik|bentrok|periksa sinkronisasi|simpan gagal',
    ),
    guide(
      'backup',
      'settings',
      'Mencadangkan dan memeriksa data',
      'Siapkan salinan yang dapat digunakan jika data tidak tersedia.',
      shared
        ? [
            'Sebagai pemilik, buka Pengaturan, Data lalu Cadangan ruang kerja.',
            'Pilih Unduh data kerja. Gunakan Periksa cadangan untuk memeriksa berkas.',
          ]
        : [
            'Sebagai pemilik, buka Pengaturan, Data lalu Cadangan ruang kerja. Pilih Unduh cadangan.',
            'Untuk memeriksa salinan, pilih Pulihkan salinan, buka JSON, periksa cakupan dan beri nama ruang baru sebelum memulihkan.',
          ],
      !owner
        ? 'Minta pemilik ruang menangani pencadangan.'
        : 'Berkas dapat memuat data anggota dan bukti. Simpan secara pribadi di luar perangkat.',
      'cadangan|backup|pulihkan data|data hilang|pulihkan salinan|hapus data|unduh data|data kerja',
    ),
    guide(
      'assistant',
      undefined,
      'Menggunakan asisten dan riwayat',
      'Gunakan Smart Knowledge untuk memeriksa data di perangkat atau tanyakan topik umum ke Dattio.',
      [
        'Buka AI di bilah atas. Pilih ikon buku untuk analisis proyek, panduan atau pemeriksaan sistem.',
        'Aktifkan Lokal di bawah kolom pesan untuk membatasi jawaban pada data dan panduan di perangkat ini. Matikan Lokal untuk mengirim pertanyaan umum atau berkas ke Dattio.',
        'Untuk percakapan, tulis pesan. Gunakan Shift+Enter untuk baris baru atau tombol panah untuk mengirim.',
        'Di Riwayat, cari judul, isi pesan atau nama berkas. Pilih obrolan untuk melanjutkan. Tinjau permintaan membuka halaman sebelum memberi izin.',
      ],
      'Riwayat tersimpan di peramban ini. Siapa pun yang menggunakan profil yang sama di peramban ini dapat membacanya. Jangan kirim kunci atau data pribadi.',
      'asisten teamour|smart knowledge|mode lokal|hanya lokal|privasi chat|riwayat chat|hapus chat|obrolan baru|ganti judul|riwayat obrolan|pakai ai|jalankan ai|izin asisten',
    ),
    guide(
      'attachment',
      undefined,
      'Mengirim gambar atau dokumen ke asisten',
      'Gunakan isi yang diperlukan saja untuk menjelaskan pertanyaan.',
      [
        'Pilih penjepit kertas, seret berkas atau tempel tangkapan layar ke kolom pesan. Periksa pratinjau sebelum mengirim.',
        'Lampirkan hingga tiga berkas, masing-masing maksimal 8 MB. Untuk PDF dan DOCX, batasi isi teks hingga 12.000 karakter per dokumen.',
      ],
      'PDF dibatasi 40 halaman. Untuk hasil pindai, kirim gambar halamannya. Lampirkan ulang jika perlu membaca berkas lagi.',
      'unggah file|kirim foto|kirim berkas|lampiran chat|kirim gambar|unggah dokumen|kirim tangkapan layar|kirim screenshot|tempel gambar|kirim pdf|kirim dokumen|kirim ss',
    ),
  ]
}

// Normalize familiar variants before matching whole words. Keep the action when it
// distinguishes sending, reviewing and correcting the same piece of evidence.
const vocabulary: Record<string, string> = {
  proyek: 'project projek projekku',
  tugas: 'task tasks tugasku',
  tim: 'team',
  anggota: 'member rekan kolega personel',
  profil: 'profile',
  beranda: 'dashboard home',
  tema: 'theme',
  sandi: 'password',
  masuk: 'login signin',
  keluar: 'logout signout',
  ponsel: 'mobile hp handphone smartphone',
  notifikasi: 'notif notip reminder',
  berkas: 'file dokumen',
  screenshot: 'ss skrinsut',
  izin: 'ijin',
  revisi: 'direvisi merevisi',
  progres: 'progress',
  arsip: 'arsipkan mengarsipkan',
  buat: 'membuat bikin membikin pembuatan buatkan',
  daftar: 'mendaftar pendaftaran registrasi',
  tambah: 'tambahkan menambah menambahkan ditambahkan ditambah',
  atur: 'mengatur setel pengaturan setelan setting settings',
  ubah: 'mengubah mengedit edit ganti mengganti merubah diubah',
  perbaiki: 'memperbaiki',
  unggah: 'mengunggah upload melampirkan lampirkan mengupload',
  unduh: 'download mengunduh',
  kirim: 'mengirim dikirim kirimkan mengirimkan ajukan mengajukan',
  undang: 'mengundang',
  sebut: 'menyebut',
  tinjau: 'meninjau direview review',
  setujui: 'menyetujui disetujui',
  verifikasi: 'memverifikasi',
  pulihkan: 'memulihkan restore mengembalikan kembalikan',
  tunjuk: 'menunjuk',
  selesai: 'menyelesaikan selesaikan menuntaskan diselesaikan',
  hitung: 'menghitung perhitungan dihitung',
  buka: 'membuka melihat lihat dibuka',
  cari: 'mencari menemukan',
  pindah: 'memindahkan pindahkan memindah dipindahkan beralih',
  alih: 'alihkan mengalihkan',
  bagi: 'membagikan membagi bagikan',
  simpan: 'menyimpan tersimpan disimpan',
  lapor: 'laporkan melaporkan',
  tutup: 'menutup',
  atasi: 'mengatasi',
  pakai: 'menggunakan gunakan memakai penggunaan',
  hapus: 'menghapus',
  salin: 'menyalin',
  batalkan: 'membatalkan',
  cetak: 'mencetak print',
  mulai: 'memulai',
  jadwal: 'menjadwalkan jadwalkan',
  kendala: 'masalah',
  risiko: 'resiko',
  kaca: 'glass',
  jalankan: 'menjalankan',
  seimbangkan: 'menyeimbangkan',
  tidak: 'tak gak ga ngga enggak nggak gk ndak gabisa',
}
const alias = new Map<string, string>()
for (const [term, alternatives] of Object.entries(vocabulary)) {
  for (const word of alternatives.split(' ')) alias.set(word, term)
}

const question =
  /\b(?:cara\w*|gimana\w*|bagaimana\w*|gmn|bagaimna|kenapa|mengapa|kok|apa|apakah|mau|ingin|tolong|panduan|tutorial|langkah\w*|jelaskan|dimana|mana|bantu|susah|kesulitan|gagal|lupa|belum|tidak|bingung|gak|ga|nggak|gk|ngga|gabisa|terkunci|hilang)\b/
const filler = new Set(
  'bagaimana gimana bagaimna caranya cara bisa saya aku kami mereka kita dia tolong mohon perlu seharusnya harus ya dong kok kenapa mengapa apa apakah mana dimana ingin mau buatkan panduan tutorial jelaskan langkah langkahnya bantu untuk dari dan atau lalu yang kan pada kalau sih tidak bisa dapat sudah masih ini itu ke di nya teamour gmn supaya agar cek belum'.split(
    ' ',
  ),
)
const context = new Set(
  'gagal hilang muncul ada tombol bagian menu aplikasi app fitur sistem sini sekarang ketika saat setelah sebelum melakukan kondisi terkunci error salah bingung susah kesulitan terus masalah kendala terbaru sendiri pengguna akun pemilik anggota pengelola peran aktif jika terhambat saja mudah benar pertama kali ulang proyek tugas tim versi 100 persen lihat buka atur buat baru ubah pakai letak posisi kiri kanan tema ai agar tapi namun masih sudah layar ponsel laptop desktop kerja ruang'.split(
    ' ',
  ),
)
function words(input: string) {
  return [
    ...new Set(
      input
        .toLowerCase()
        .replace(/\bteam\s*our\b/g, 'teamour')
        .replace(/\bdasb[o0]r\b/g, 'beranda')
        .replace(/\bsub[\s-]+tugas\b/g, 'subtugas')
        .replace(/\b(?:kata\s+sandi|kata\s+kunci\s+akun)\b/g, 'sandi')
        .replace(/\b(?:unggah|upload)\s+(?=gambar|foto|screenshot|tangkapan|pdf)/g, 'kirim ')
        .replace(/\bdi\s+mana\b/g, 'dimana')
        .split(/[^a-z0-9]+/)
        .filter(Boolean)
        .map((word) => (word.length > 5 ? word.replace(/nya$/, '') : word))
        .map((word) => alias.get(word) ?? word)
        .filter((word) => !filler.has(word)),
    ),
  ]
}

type Match = { guide: Guide; score: number; complete: boolean; covered: Set<string> }

function rank(query: string, guides: Guide[]): Match[] {
  const input = words(query)
  if (!input.length || input.length > 40) return []
  const matches: Match[] = []
  for (const guide of guides) {
    let score = 0
    let complete = false
    const covered = new Set<string>()
    for (const phrase of [guide.title, ...guide.keywords]) {
      const tokens = words(phrase)
      const found = tokens.filter((word) => input.includes(word))
      if (!found.length) continue
      for (const word of found) covered.add(word)
      const exact = found.length === tokens.length
      complete ||= exact
      const weight = found.reduce((sum, token) => sum + (context.has(token) ? 1 : 3), 0)
      score = Math.max(score, (exact ? 10 : 0) + weight + found.length / tokens.length)
    }
    if (!complete && input.length > 1 && [...covered].every((word) => context.has(word))) continue
    if (score) matches.push({ guide, score: score + covered.size / input.length, complete, covered })
  }
  return matches.sort((a, b) => b.score - a.score)
}

export function findGuides(query: string, session: Session, shared: boolean): Guide[] {
  const guides = featureGuides(session, shared)
  if (!query.trim()) return guides
  return rank(query, guides)
    .slice(0, 5)
    .map((match) => match.guide)
}

export function answerGuide(
  query: string,
  session: Session,
  shared: boolean,
): { text: string; action?: string } | undefined {
  const message = query.trim().toLowerCase()
  if (message.length > 320 || !question.test(message)) return
  if (
    /\b(apa itu|pengertian|contoh|definisi|secara umum|rumus|ide untuk)\b/.test(message) &&
    !/\bteam\s*our\b/.test(message)
  )
    return
  const terms = words(message)
  const [result] = rank(message, featureGuides(session, shared))
  // A weak topic overlap is useful in the guide search but must not hijack free chat.
  if (!result?.complete || terms.some((word) => !result.covered.has(word) && !context.has(word))) return
  const { title, purpose, steps, note, action } = result.guide
  const text = [title, purpose, ...steps.map((step, i) => i + 1 + '. ' + step), note].join('\n')
  return { text, action }
}
