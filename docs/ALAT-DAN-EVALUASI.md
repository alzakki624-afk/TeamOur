# Alat kerja dan evaluasi proyek

## Dari kebutuhan ke pekerjaan

1. Buat proyek dan tambahkan anggotanya. Pilih **Proyek > Alat kerja** atau buka menu akun lalu **Alat kerja**. Pastikan nama proyek di atas panel benar.
2. Pilih kategori atau ketik sebagian nama alat. Pencarian alat melintasi kategori. Pengelola dapat menyimpan kegiatan, mengaitkannya dengan tugas, dan membuka riwayatnya pada **Catatan**.
3. Sebelum menyimpan, periksa satuan, tanggal, hasil hitung dan siapa yang akan melihat data. Gunakan kode pesanan atau inisial, hindari data pribadi yang tidak diperlukan.
4. Gunakan tindakan yang sesuai pada catatan. Beberapa alat menunggu keputusan atau membuka tanggapan anggota. Anggota melihat tanggapan sendiri dan pengelola meninjaunya. Layanan tim membutuhkan akun anggota dan akses ke proyek.
5. Bila syaratnya terpenuhi, pilih **Buat tugas lanjutan**. Tentukan pelaksana dan tenggat. Buka tugas dari catatan, kirim hasil, lalu periksa bukti dan sumber untuk tiap kriteria.

Contoh untuk kegiatan organisasi. Cari **Dana sesuai tujuan**, masukkan alokasi dan peruntukan, lalu periksa hasil sebelum membukukan. Untuk pembelian gabungan, buka **Daftar belanja lintas kegiatan**, masukkan kebutuhan dua kegiatan dengan satuan sama, kemudian catat jumlah yang dibeli. Buat tugas untuk sisa kebutuhan. Catatan tidak memesan barang atau memindahkan uang.

## Mengukur hasil

- Di **Laporan > Evaluasi proyek > Bobot dan jam**, sepakati nilai relatif tiap hasil utama. Tiga poin memiliki bobot tiga kali satu poin. Satu tugas hanya mendapat nilai setelah terverifikasi. Hasil berbobot tampil saat semua tugas utama mempunyai nilai. Subtugas tidak dihitung dua kali.
- Isi jenis dan jam aktual. Hitungan selisih hanya memakai tugas terverifikasi yang sudah dilengkapi. Di **Hasil**, buka selisih per jenis dan waktu tinjauan per jenis bukti. Nilai peringatan konsentrasi tinjauan berdasarkan pengalaman tim.
- Di **Jadwal**, pilih satu tugas dan ubah tambahan hari. Periksa perubahan tanggal akhir dan cadangan. Simulasi memakai jam tersisa, kalender dan urutan prasyarat. Penerus mulai paling cepat hari berikutnya. Waktu tunggu pihak luar tidak masuk estimasi ini. Untuk tambahan pekerjaan, pilih anggota dan tenggat. Jam menggunakan zona waktu perangkat.
- Di **Perbandingan**, beri nama kondisi awal sebelum intervensi. Setelah perubahan, lihat perbandingan dengan titik itu. Bila cakupan berubah, pisahkan hasil sebelum menarik kesimpulan.
- Angka merupakan alat bantu keputusan. Stok, alokasi dan jadwal ruang dihubungkan antarcatatan dalam proyek yang sama. Untuk satu fasilitas bersama, sepakati satu proyek rujukan.

## Asisten dan data tim

**Smart Knowledge** dapat menyimpan SOP berversi dan singkatan proyek. Atur pemilik, hak baca dan masa berlaku. Perintah untuk mengubah prioritas menawarkan draf, konfirmasi dan pengurungan. Mode lokal tidak memanggil penyedia. Saat mengirim berkas, buka pratinjau teks dan tinjau halaman yang tidak terbaca. Untuk pindaian, lampirkan gambar, siapkan permintaan baca teks dan periksa lagi sebelum mengirim.

Pada server uji privat yang memiliki rahasia penyedia, `node scripts/benchmark-models.mjs` menampilkan rencana tanpa mengirim. Opsi `--send` memakai hingga sembilan panggilan berbiaya dengan input sintetis. Batasi memakai `--model "Nama model"`. Opsi `--rates tarif.json` menerima objek per nama model dengan angka `input` dan `output` dalam mata uang sama per sejuta token. Biaya kosong bila tarif atau pemakaian tidak tersedia. Penilaian jawaban angka sengaja ketat. Bandingkan kategori yang sama dengan beberapa pengulangan sebelum memilih model.

## Operasional

GitHub Pages menyimpan akun dan ruang di peramban. Instal paket privat untuk akun lintas perangkat. Baca [panduan server](../server/README.md) dan [pemantauan](PEMANTAUAN.md). Akses operator bersifat opsional dan membutuhkan akun terverifikasi yang ditunjuk saat konfigurasi layanan.

Buat paket dengan `npm run build` lalu `node scripts/package-team.mjs dist tmp/TeamOur-Server.zip`. Ekstrak ke direktori privat baru dan ikuti README dalam paket. Jalankan `node scripts/benchmark-team.mjs` dari sumber untuk uji beban sintetis dengan data sementara. Hasil loopback tidak mengukur internet atau banyak tim sekaligus.
