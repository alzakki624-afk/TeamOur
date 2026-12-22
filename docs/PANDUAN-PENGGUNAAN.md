# Panduan TeamOur

## Mulai dari kebutuhan tim

Pilih **Buat ruang kerja sendiri** di halaman masuk. Masukkan jenis ruang, nama ruang, dan nama panggilan pemilik. Anda dapat mengundang anggota dari **Ruang kerja**. Jenis ruang hanya membantu memilih contoh pekerjaan. Keanggotaan proyek dan peran menentukan akses.

| Kebutuhan | Contoh ruang | Pekerjaan pertama |
| --- | --- | --- |
| Usaha | Studio Selaras | Siapkan pesanan dan tunjuk penanggung jawab pengiriman |
| Organisasi | Komunitas Berbagi | Atur acara dan tetapkan koordinator tiap bagian |
| Pendidikan | Tim Riset | Bagi tugas penelitian dan peninjauan hasil |
| Umum | Tim Kreatif | Buat proyek dari awal |

Di versi statis, gunakan identitas dan dokumen contoh. Akun simulasi bisa dipilih orang lain yang memakai profil browser yang sama. Jika ingin mencoba sesi terpisah dengan akun dan undangan pribadi, gunakan [mode tim](../server/README.md).

## Coba Project Aurora

Di halaman masuk, buka **Panduan demo** lalu pilih **Coba latihan interaktif** untuk menyetujui bukti tanpa mengubah proyek. Untuk menjalankan alur penuh, pilih peran lalu tekan **Masuk**. Di ponsel, buka **Lainnya** untuk menemukan profil, pengaturan, dan menu tambahan. Pilih ikon tema untuk mengaktifkan Clear, Tinted, atau mengikuti pengaturan perangkat. Dokumen bukti contoh juga mengikuti pilihan tersebut.

1. **Eka, Owner** dapat mengatur anggota, peran, kapasitas, dan ruang kerja. Gunakan akun ini untuk menambah Project Manager atau Member. Pada ruang baru, tambahkan setidaknya satu rekan agar pengirim dan peninjau bisa berbeda.
2. **Andi, Project Manager** melihat 12 tugas Project Aurora. Pilih **Lihat dampak** untuk menelusuri empat tugas yang menunggu Backend API. Dari **Tim**, periksa ketersediaan anggota sebelum memindahkan pekerjaan. Di **Risiko**, bandingkan opsi sebelum menyetujui tindak lanjut.
3. Buka **Proyek**, lalu **Papan**. Pilih **Buat tugas**. Periksa nama proyek, isi rincian, pilih Citra sebagai pelaksana dan Andi sebagai peninjau. Bila tugas kedua harus menunggu tugas pertama, pilih tugas pertama sebagai prasyarat. Pilihan status dan tombol **Pindahkan** dapat digunakan tanpa menyeret kartu.
4. **Citra, Member** membuka **Tugas saya**, memperbarui progres dan mengirim bukti. Sertakan tautan HTTPS atau berkas PNG, JPEG, WebP, atau PDF hingga 250 KB. Gambar bisa dipratinjau. Simpan berkas yang lebih besar di tempat yang dapat diakses peninjau, lalu kirim tautannya.
5. Kembali sebagai Andi dan buka **Bukti**. Periksa hasil sebelum menyetujui atau meminta revisi dengan alasan. Bila ada revisi, Citra memperbaiki pekerjaan dan mengirim ulang. Bandingkan versi sebelum menerima hasil. Tugas prasyarat yang lolos verifikasi dapat membuka pekerjaan berikutnya.
6. Telusuri keputusan di **Aktivitas**. Gunakan **Notifikasi** untuk menindaklanjuti hal yang relevan. Di **Laporan**, pilih periode untuk memeriksa perubahan, mengunduh CSV, atau mencetak ringkasan beserta riwayat.

## Membaca angka proyek

| Indikator | Cara membaca |
| --- | --- |
| Terverifikasi | Tugas terverifikasi dibagi seluruh tugas. Pada demo awal, 3 dari 12 tugas menghasilkan 25%. Setelah persetujuan Test Plan, 4 dari 12 menjadi 33%. |
| Target | Persentase tugas dengan tenggat sampai hari ini. Target awal 25%. Persentase waktu proyek yang sudah berlalu dihitung terpisah. |
| Beban 7 hari | Sisa jam tugas yang masuk periode dibagi kapasitas pada periode tersebut. Perhitungan memperhitungkan hari tidak tersedia dan pekerjaan di proyek lain. Budi mendapat 15 jam untuk kapasitas 12 jam, sehingga bebannya 125%. |
| Dampak | Semua tugas aktif yang menunggu langsung maupun tidak langsung, masing-masing dihitung sekali. |
| Kesehatan | Rata-rata berbobot progres 30%, tenggat 25%, beban 20%, bukti 15%, dan aktivitas 10%. Faktor tanpa data dikeluarkan dari pembagi. |

Pada demo awal, skor 85/100 masih **Perlu perhatian** karena ada hambatan berprioritas tinggi. Status Sehat memerlukan skor minimal 80 tanpa hambatan atau keterlambatan prioritas tinggi atau kritis. Skor di bawah 60 masuk kategori Kritis. Angka membantu diskusi tim dan tidak mengukur prestasi individu. Angka dan tenggat contoh dihitung ketika data dibuat, sehingga hasil dapat berubah di hari berikutnya.

## Menyimpan dan memulihkan data lokal

- Gunakan browser, profil, dan alamat yang sama untuk kembali ke ruang lokal. Draf formulir tugas dan proyek berada di sesi tab. Selesaikan pekerjaan sebelum menutup tab.
- Jika ada konflik suntingan, bandingkan nilai terbaru dengan draf sebelum menyimpan. Saat browser menolak penyimpanan, periksa ruang yang tersedia dan izin penyimpanan situs.
- Sebagai Owner, buka **Pengaturan** dan **Unduh cadangan**. Berkas JSON berisi data anggota dan bukti. Simpan secara pribadi. **Pulihkan salinan** membuat ruang baru untuk seluruh data atau satu proyek terpilih.
- Jika data tidak terbaca, pilih **Unduh data lama** sebelum mempertimbangkan mulai ulang. Mulai ulang dari layar pemulihan mengganti seluruh penyimpanan data aplikasi. Untuk mengulang Project Aurora saja, gunakan **Atur ulang data demo** di pengaturan Eka pada Aurora Digital Lab.
- Menghapus data situs akan menghapus data lokal. Mode tim menyimpan perubahan pada server terpisah. Lihat [petunjuk server](../server/README.md) untuk batas dan lokasi penyimpanan.

