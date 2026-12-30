# Catatan pengujian BukuUsaha 0.1.0

Pemeriksaan pada 30 Desember 2026 menggunakan data sintetis di Ubuntu 24.04.5 LTS x64. Paket yang dapat diperiksa di lingkungan pengembangan ini adalah paket Linux x64. **Status rilis Windows masih terbuka.** Uji mesin dan tampilan statis tidak mencakup semua perilaku dialog sistem, printer, kestabilan driver, skala layar atau instalasi.

## Hasil dan cakupan

Gunakan `npm run verify` untuk membangun antarmuka dan menjalankan pengujian lokal. Setiap skenario menggunakan penyimpanan sementara atau basis data dalam memori. Pengujian domain memeriksa rekonsiliasi setelah setiap perintah yang berhasil, kecuali skenario yang sengaja membuat data tidak konsisten.

| Kasus | Pemeriksaan yang dilakukan | Bukti tambahan yang diperlukan |
| --- | --- | --- |
| TC-01 hingga TC-05 | Inisialisasi, ekuitas awal, print tunai tanpa pemilih pelanggan, piutang dan pelunasan, belanja di toko | Coba dari installer offline |
| TC-06 hingga TC-12 | Penerimaan 4 + 6, pembagian ongkir, pembayaran bertahap, HPP, rim, stok negatif, beban tinta dan simulasi | Verifikasi form cetak dan belanja di layar target |
| TC-13 hingga TC-18 | Desain, satuan luas, DP, penyerahan, bahan dalam proses, pembatalan, transfer, modal dan prive | Jalankan skenario penyerahan di Electron |
| TC-19 hingga TC-21 | Pembalikan, ketergantungan, referensi pengganti, klik ganda, kegagalan transaksi dan rekonsiliasi independen | Periksa penghentian paksa di instalasi uji |
| TC-22 hingga TC-24 | Snapshot SQLite saat WAL aktif, arsip ke direktori terpisah, pemulihan ke pembukuan kosong, kerusakan, versi, jalur, kegagalan pengaman dan tujuan hilang | Uji dua komputer Windows dan flashdisk fisik, termasuk lepas media dan ruang penuh |
| TC-25 | Konfigurasi NSIS x64, skrip pembangun dan pemeriksa paket | Bangun EXE, instal dan perbarui pada Windows 10 serta 11 x64 |
| TC-26 hingga TC-30 | Retur sebagian, opname dan konflik mutasi, revisi, maklon, gagal cetak serta penyertaan lampiran | Periksa pembukaan berkas melalui aplikasi Windows terkait |
| TC-31 dan TC-32 | CSV dan XLSX sesuai filter, HTML dokumen, isolasi biaya vendor, aktivitas, kunci periode dan cetak ulang tanpa jurnal baru | Periksa hasil PDF Electron serta cetak fisik |
| TC-33 hingga TC-35 | Render statis 20 baris, kesalahan jumlah, label status, warna teks dan keberadaan aset lokal | Uji viewport, navigasi keyboard, fokus, font dan status sebenarnya di Electron |

Berkas berikut memuat skenario yang bisa dijalankan ulang.

- `tests/domain.test.mjs` dan `tests/reports.test.mjs` menguji transaksi serta kesesuaian laporan lintas periode.
- `tests/backup.test.mjs` dan `tests/io.test.mjs` menguji pemulihan, retensi, ekspor, impor dan penyimpanan antar-sesi.
- `tests/bridge.test.mjs` menghubungkan preload, handler IPC, SQLite, ekspor dan pemulihan. Transportasi IPC, jendela, pencetak PDF dan dialog sistem disimulasikan.
- `tests/renderer.test.mjs` merender komponen React dengan data SQLite. `tests/contrast.test.mjs` memeriksa palet teks dan warna latar dari CSS.
- `e2e/desktop.spec.ts` berisi lima skenario Playwright untuk alur kasir, PDF, 20 baris, piutang, pesanan dan penjagaan draf saat jendela ditutup.

Di lingkungan pengujian terbatas, Chromium berhenti pada `shutdown: Operation not permitted` sebelum jendela terbuka. Build Windows terhenti saat mengunduh runtime Electron Windows akibat `getaddrinfo EAI_AGAIN github.com`. Kedua langkah tersebut perlu dijalankan kembali di terminal desktop yang dapat membuka Electron dan mengunduh alat build.

## Pengukuran data besar

Jalankan `npm run bench` dengan Node.js 24. Parameter opsional untuk jumlah penjualan awal dan jumlah sampel dapat diberikan melalui `npm run bench -- 100000 20`. Skrip mengisi basis data terpisah di folder sementara, menutup dan membuka ulang basis data, mengukur operasi, memeriksa rekonsiliasi lalu membersihkan data percobaan.

- Mesin uji menggunakan Intel Core i3-1115G4 3,00 GHz, RAM terdeteksi 11 GiB, SSD NVMe, kernel Linux 7.0.0-44-generic dan Node.js 24.22.1.
- Data berisi 10.000 produk serta 100.000 penjualan jasa tunai satu baris yang tersebar selama tahun 2025. Pembuatan data membutuhkan 125 detik. Berkas utama sekitar 580 MiB.
- Pengisian data sementara memakai `synchronous=NORMAL`. Pengukuran dilakukan setelah membuka ulang penyimpanan dengan `WAL` dan `synchronous=FULL` seperti aplikasi.
- Pembukaan layanan dan pembacaan keadaan awal memerlukan 1.190,4 ms. Pemeriksaan rekonsiliasi memerlukan 1.146,6 ms. Laporan bulan Desember memuat 8.494 baris setelah satu penjualan pengukuran awal.
- Tabel menunjukkan milidetik proses utama. Persentil ke-95 memakai data urutan ke-19 dari 20 pengulangan terurut. Pencarian menyaring katalog yang sudah dibaca ke memori. Kolom pembacaan ulang merangkum pemuatan profil, produk, saldo, stok dan draf.

| Operasi | Pengukuran awal | Median 20 ulangan | Persentil ke-95 | Maksimum ulangan |
| --- | ---: | ---: | ---: | ---: |
| Pencarian katalog | 1,3 | 4,2 | 12,0 | 16,7 |
| Dashboard bulanan | 241,1 | 214,5 | 246,2 | 294,4 |
| Daftar 50 penjualan | 0,7 | 0,3 | 0,3 | 0,5 |
| Simpan penjualan | 14,7 | 4,7 | 5,5 | 5,9 |
| Baca ulang keadaan aplikasi | — | 108,8 | 119,8 | 123,2 |
| Laporan laba rugi bulanan | 66,8 | 69,3 | 87,1 | 105,1 |
| Laporan penjualan bulanan | 97,8 | 85,6 | 97,8 | 97,9 |

Pengukuran ini belum memasukkan waktu membuka Chromium, komunikasi antarproses dan penggambaran tampilan. Data jasa satu baris juga belum menggambarkan beban pesanan panjang, lampiran besar dan produksi campuran. Ukur ulang di perangkat sasaran dengan RAM 4 dan 8 GB. Catat waktu sejak tindakan pengguna sampai tampilan siap dipakai.

## Pemeriksaan paket dan Windows

1. Dari terminal desktop, jalankan `npm run test:e2e`. Tangkapan layar pengujian dibuat di `.local/qa/`. Periksa tampilan 1366 × 768 dengan skala 100% dan ulangi pada skala yang biasa dipakai operator.
2. Di Windows x64 dengan Node.js 24, jalankan `.\scripts\build-windows.ps1` melalui PowerShell. Alternatif untuk membuat paket dari Linux dengan Wine adalah `WINEPREFIX="$PWD/.local/wine" npm run dist:win`. Build di Linux tetap perlu diperiksa di Windows.
3. Periksa nama installer, berkas `.sha256`, arsitektur dan isi ASAR. `npm run check:win` memeriksa executable, sumber aplikasi, aset dan keluaran. Pada sistem target, pemeriksa menjalankan mesin paket dalam mode Node dengan data uji lokal. Pengujian jendela dan instalasi dilakukan tersendiri. Proyek ini tidak menyertakan sertifikat penandatanganan.
4. Pada komputer uji Windows 10 dan 11 x64 tanpa Node.js terpisah, putuskan internet, instal, buka, buat pembukuan dan ikuti [contoh operasi harian](Panduan.md). Uji pula dua kali membuka aplikasi dan cetak ulang PDF.
5. Buat cadangan ke flashdisk dengan logo, bukti dan desain. Pulihkan ke komputer kedua dalam keadaan offline. Cocokkan saldo, nilai stok, dokumen, bukti, file kerja dan rekonsiliasi. Ulangi dengan salinan arsip yang sengaja dirusak. Pastikan data aktif tetap utuh.
6. Di instalasi uji, buat salinan pengaman dan pasang versi yang lebih baru dengan identitas aplikasi yang sama. Periksa penyimpanan setelah pembaruan dan pastikan penolakan versi yang tidak cocok tetap aman. Saat ini hanya skema 1 dan arsip seri 0.1.x yang didukung. Migrasi lintas versi skema belum diuji.
7. Catat versi Windows, CPU, RAM, disk, skala layar, printer dan hasil pengujian sebelum menandai siap rilis.
