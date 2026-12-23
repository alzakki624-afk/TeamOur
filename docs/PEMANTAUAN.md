# Pemantauan dan pemulihan rilis TeamOur

## Pemeriksaan berkala

Jalankan `node scripts/check-public.mjs` untuk pemeriksaan langsung. Alur **Ketersediaan TeamOur** dalam GitHub Actions dijadwalkan pada menit ke-17 setiap empat jam UTC di cabang `main` repositori publik `alzakki624-afk/TeamOur`. Alur juga dapat dijalankan secara manual dari `main`. Penjadwalan memerlukan Actions yang aktif dan berkas alur pada cabang utama. Periksa riwayat eksekusi untuk memastikan pemeriksaan benar-benar berlangsung.

Pemeriksa membaca [halaman TeamOur](https://alzakki624-afk.github.io/TeamOur/), elemen aplikasi, berkas JavaScript dan CSS yang tertaut, logo, dua pratinjau, serta [status gateway](https://teamour.baku-hisap-part94.chatgpt.site/api/health). Respons gateway perlu mengizinkan origin situs, mengembalikan `ok` dan menyatakan konfigurasi percakapan tersedia. Pemeriksa hanya memakai GET tanpa kredensial. Tidak ada pesan, isi ruang kerja, panggilan model atau email yang dikirim.

Setiap permintaan memiliki batas 12 detik. Setelah satu kegagalan, pemeriksa menunggu 20 detik lalu mengulangi rangkaian sekali. Dua kegagalan membuat proses keluar dengan kode 1. Lihat tanda gagal di Actions. Alur tidak mengirim pemberitahuan eksternal atau mengubah situs.

Catat waktu UTC, jumlah aset, durasi dan sidik SHA-256 gabungan dari eksekusi yang berhasil bersama revisi `main`, revisi `gh-pages` dan versi gateway. Sidik berubah saat berkas berubah. Status ini tidak menguji percakapan berbayar atau menilai ketepatan respons model. Rute `#/login` dan `#/daftar` dirender oleh peramban dari HTML yang sama. Uji kedua rute dan alur masuk dengan pengujian antarmuka sebelum menandai rilis siap.

## Jika dua pemeriksaan gagal

1. Periksa langkah gagal dan waktunya. Ulangi pemeriksaan dari jaringan lain. Jika HTML gagal, periksa pengaturan Pages dan cabang penerbitan. Jika aset gagal, bandingkan nama berkas yang dirujuk HTML dengan berkas dalam rilis yang sama.
2. Jika hanya gateway gagal, periksa status layanannya, asal permintaan dan ketersediaan konfigurasi di pengelola layanan. Hindari menyalin kunci atau respons pribadi ke log. Gunakan Smart Knowledge lokal selama pemulihan.
3. Pilih revisi terakhir yang lulus pemeriksaan berikut pengujian masuk dan daftar. Simpan revisi yang sedang aktif untuk analisis. Pastikan tidak ada penerbitan lain yang berjalan.

## Mengembalikan situs

Gunakan direktori kerja Git terpisah agar perubahan lokal tetap utuh. Ambil cabang `gh-pages` dari repositori pribadi. Ganti `REV_LULUS` dengan SHA rilis Pages yang sudah diverifikasi. Pastikan kandidat hanya memuat hasil build publik, tanpa video lokal, identitas peserta, data akun, kunci atau berkas server privat.

```sh
git fetch origin gh-pages
git worktree add -b pemulihan-pages ../teamour-pemulihan origin/gh-pages
cd ../teamour-pemulihan
git log --oneline -10
git restore --source=REV_LULUS --staged --worktree -- .
git diff --cached --stat
```

Periksa situs kandidat secara lokal. Jika hasilnya benar, buat komit pemulihan biasa pada cabang tersebut dan terbitkan ke `gh-pages` dengan izin pengelola. Jangan menimpa riwayat percabangan. Jika target telah maju, hentikan dan periksa rilis baru terlebih dahulu.

```sh
git commit -m "Pulihkan rilis Pages terakhir yang lulus"
git push origin HEAD:gh-pages
```

Jika gangguan berasal dari gateway, gunakan versi gateway terakhir yang telah diuji dan cocok dengan klien. Pertahankan penyimpanan serta konfigurasi rahasia yang masih berlaku. Jika perubahan juga melibatkan data server privat, ikuti [panduan pencadangan dan pemulihan server](../server/README.md) di direktori baru sebelum melakukan perpindahan.

Setelah penerbitan selesai, jalankan ulang pemeriksa publik, bandingkan sidik dengan rilis terpilih, lalu buka kedua rute dari peramban baru. Catat waktu pulih dan hasil pengujian. Perbaiki sumber di `main` sebelum rilis berikutnya.
