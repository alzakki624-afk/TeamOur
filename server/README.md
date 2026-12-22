# TeamOur untuk uji kolaborasi privat

Server opsional ini menggunakan Node.js 24 dan satu ruang kerja. Versi statis tetap berjalan mandiri. Data akun demo di browser dan data server terpisah.

## Menjalankan di satu komputer

Dari folder proyek dengan dependensi yang sudah terpasang, jalankan

```sh
npm run build
node server/main.mjs
```

1. Buka tautan penyiapan privat dari terminal. Tautan berlaku satu jam. Jika kedaluwarsa sebelum akun dibuat, jalankan ulang server untuk mendapat tautan baru.
2. Buat akun pemilik dan pilih jenis ruang kerja. Gunakan alamat email yang berbeda untuk setiap anggota. Kata sandi harus terdiri dari 12 hingga 256 karakter.
3. Di **Ruang kerja**, pilih **Undang anggota**, isi data, pilih peran, lalu pilih **Tambah anggota**.
4. Di bagian **Undangan akun**, pilih penerima dan **Buat tautan**. Bagikan secara pribadi. Server tidak mengirim email. Tautan hanya bisa digunakan satu kali, dengan email yang sesuai, selama 24 jam. Tautan baru menggantikan tautan lama. Pilih **Cabut tautan** untuk membatalkan.
5. Untuk menguji akun kedua di komputer yang sama, buka tautan dalam profil browser terpisah atau jendela privat. Tambahkan anggota tersebut ke proyek agar proyek terlihat olehnya.
6. Saat masuk kembali, buka `http://127.0.0.1:4280`. Sesi berakhir setelah delapan jam atau saat server dihentikan. Hentikan dengan Ctrl+C.

Tab aktif memeriksa perubahan setiap empat detik dan saat kembali mendapat fokus. Setiap penyimpanan menggunakan versi terakhir ruang kerja. Jika versi sudah berubah, server menolak penyimpanan. Gunakan **Unduh perubahan** untuk menyimpan salinan data Anda, periksa versi terbaru dan masukkan kembali perubahan yang diperlukan.

## Konfigurasi dan batasan

Alamat bawaan hanya bisa diakses komputer server. Untuk uji lintas perangkat pada jaringan privat, operator perlu menyiapkan nama host, sertifikat TLS tepercaya, kunci dan pembatasan akses jaringan. Atur variabel lingkungan sebelum menjalankan server.

| Variabel                      | Arti                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `TEAMOUR_HOST`                | Alamat antarmuka privat server. Bawaan `127.0.0.1`.                                                           |
| `TEAMOUR_PORT`                | Port server. Bawaan `4280`.                                                                                   |
| `TEAMOUR_ORIGIN`              | Origin HTTPS persis seperti yang dibuka pengguna, termasuk port bila diperlukan, tanpa garis miring di akhir. |
| `TEAMOUR_CERT`, `TEAMOUR_KEY` | Lokasi sertifikat dan kunci server dalam format PEM, di luar proyek.                                          |
| `TEAMOUR_DATA`                | Folder data lokal di luar folder publik dan repositori. Bawaan `~/.teamour/shared`.                           |

Jalankan satu proses per folder data. Berkas `workspace.json` menyimpan data proyek, lampiran, hash kata sandi dengan salt dan hash token undangan. Isi proyek tidak dienkripsi di berkas. Lindungi folder dengan izin sistem operasi. Hentikan proses sebelum menyalin berkas untuk cadangan. Jangan unggah berkas, kunci, tautan atau hasil ekspor ke repositori.

Gunakan data uji. Mode ini dirancang untuk demonstrasi tim kecil di lingkungan privat. Batas permintaan 6 MB berlaku untuk seluruh data ruang kerja yang dikirim dalam satu penyimpanan. Semua anggota dapat melihat direktori tim. Pemulihan kata sandi, verifikasi kepemilikan email, cadangan terjadwal dan pemantauan produksi belum tersedia.

Uji integrasi dua sesi memakai port lokal dan direktori sementara. Jalankan `node --test server/server.test.mjs`.
