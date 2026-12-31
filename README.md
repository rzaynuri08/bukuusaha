# BukuUsaha

Aplikasi desktop untuk mengelola penjualan cetak, jasa desain, pesanan, persediaan dan pembukuan dalam rupiah. Aplikasi bekerja secara lokal untuk satu usaha, satu pengguna dan satu gudang. Transaksi harian, laporan, pencadangan dan pemulihan dapat berjalan tanpa internet.

**Versi pengembangan 0.1.1.** Target distribusi adalah Windows 10 dan 11 x64. Pengujian instalasi, pembaruan dan pemulihan antarkomputer di Windows masih diperlukan sebelum rilis operasional. Gunakan data contoh saat mencoba.

- [Panduan pemilik usaha](docs/Panduan.md) memuat contoh pembelian satu rim kertas, penjualan, DP, koreksi dan cadangan.
- [Pengujian dan kesiapan rilis](docs/Pengujian.md) mencatat cakupan, hasil ukur dan pemeriksaan yang masih harus dilakukan.

## Menjalankan aplikasi

Jika paket Linux sudah dibuat, buka `release/linux-unpacked/bukuusaha`. Pertahankan semua berkas di sekitar program tersebut. Di Windows, instal melalui berkas `BukuUsaha-0.1.1-Setup-x64.exe` setelah paket Windows berhasil dibuat dan diperiksa. Komputer pengguna tidak memerlukan instalasi Node.js atau server basis data.

Untuk pengembangan, gunakan Node.js 24 x64 dan npm. Dari direktori proyek, pasang dependensi terkunci dan unduh runtime Electron satu kali dengan koneksi internet.

```sh
npm ci --no-fund --no-audit
npm run fetch:electron
npm start
```

Jika dependensi dan Electron sudah tersedia, cukup jalankan `npm start`. Perintah ini membangun antarmuka dan membuka aplikasi tanpa menjalankan server web. Di layar pertama, pilih **Buat pembukuan** atau **Pulihkan cadangan**. Katalog awal opsional berisi delapan contoh tanpa mutasi stok, transaksi atau saldo contoh.

## Alur yang tersedia

| Area | Fungsi |
| --- | --- |
| Dashboard | Periode, kas, omzet, laba, tagihan, stok minimum, grafik dan pekerjaan yang mendekati tenggat |
| Penjualan dan pesanan | Harga satuan, meter dan luas, diskon, pembayaran campuran, DP, piutang, pemakaian bahan, penyerahan dan retur |
| Produksi | Antrean, revisi, maklon, biaya langsung, gagal cetak dan berkas pekerjaan |
| Produk dan persediaan | Katalog, komposisi, kemasan, rata-rata bergerak, kartu stok, penyesuaian dan opname |
| Pembelian | Penjual bebas, resi, uang muka, penerimaan per kiriman, utang, pembatalan sisa dan retur |
| Keuangan | Kas, bank, dompet digital, transfer, modal, prive, cicilan, bunga dan refund |
| Laporan | 17 laporan termasuk laba rugi, neraca, arus kas, perubahan ekuitas, jurnal dan buku besar. Ekspor CSV, XLSX, PDF dan cetak |
| Pengaturan | Profil, saldo awal, akun, kategori, penguncian periode, jejak aktivitas dan arsip lokal |

## Pintasan

| Tombol | Tindakan |
| --- | --- |
| `F2` | Buka penjualan langsung dari halaman utama |
| `Ctrl+K` | Cari dokumen atau item |
| `F3` | Kembali ke pencarian produk di transaksi |
| `↑`, `↓`, `Enter` | Pilih hasil pencarian dan pindah ke jumlah |
| `F8` atau `Ctrl+Enter` | Konfirmasi transaksi setelah memeriksa isian |
| `Esc` | Tutup dialog atau tinjau perubahan yang belum disimpan |

## Penyimpanan dan perlindungan data

Data operasional berada di direktori `userData` milik Electron. Lokasi aktif dapat diperiksa di **Pengaturan → Cadangan & pemulihan**. Umumnya folder dasar ada di `%APPDATA%\BukuUsaha` pada Windows atau `~/.config/BukuUsaha` pada Linux, mengikuti konfigurasi sistem.

| Lokasi relatif | Isi |
| --- | --- |
| `books/active/database/book.sqlite` | Data usaha, akun, transaksi, stok, jurnal dan pengaturan usaha |
| `books/active/` | Lampiran tersalin, logo, gambar dan bukti |
| `books/backups/` | Tujuan cadangan bawaan, dapat diganti lewat dialog sistem |
| `books/safety/` | Salinan pengaman sebelum pemulihan atas data aktif |
| `config/destination.json` | Tujuan cadangan khusus komputer ini |
| `logs/app.log` | Rincian teknis jika proses mengalami kesalahan |

Gunakan fitur **Cadangkan sekarang** untuk membuat arsip `.bku` dari snapshot SQLite yang konsisten. Simpan satu salinan di perangkat terpisah. Basis data dan arsip belum dienkripsi. Jaga akses ke komputer dan media penyimpanan. Hindari menambahkan data nyata, lampiran, laporan atau cadangan ke repositori. Aplikasi tidak menyinkronkan data ke GitHub.

## Arsitektur

- `src/ui` berisi React dan TypeScript, font Plus Jakarta Sans, ikon lokal dan antarmuka bahasa Indonesia. Vite menulis hasil build ke `out/`.
- `src/main/index.mjs` membuat jendela Electron terisolasi dan membatasi sumber daya ke protokol lokal `buku://app/`. `preload.cjs` mengekspos operasi terbatas melalui `contextBridge`. Kontrak TypeScript berada di `src/ui/model.ts`.
- `src/domain` memvalidasi perintah bisnis dan menerapkan aturan pembukuan. Satu konfirmasi menyimpan dokumen, mutasi, tagihan, jurnal dan jejak aktivitas dalam satu transaksi SQLite. ID permintaan mencegah pencatatan ganda.
- `src/main/storage.mjs` menggunakan `node:sqlite` bawaan runtime Electron tanpa modul SQLite tambahan. Skema versi 1 memakai relasi, tabel STRICT, WAL dan pemeriksaan integritas. Rupiah berupa bilangan bulat. Kuantitas memakai empat angka desimal dan perhitungan proporsi menggunakan `BigInt`.
- `src/main/archive.mjs` membuat snapshot, memverifikasi checksum SHA-256, memeriksa integritas dan memulihkan data lewat direktori sementara. `src/main/spreadsheet.mjs` dan `output.mjs` menangani Excel dan keluaran dokumen.

## Pengujian dan pembuatan paket

| Perintah | Kegunaan |
| --- | --- |
| `npm run verify` | Periksa TypeScript, bangun antarmuka, lalu uji mesin, data, tampilan statis dan komunikasi antarlapisan |
| `npm run test:e2e` | Buka Electron dengan Playwright, direktori data sementara dan layar 1366 × 768 |
| `npm run bench` | Ukur proses utama pada 10.000 produk dan 100.000 penjualan sementara |
| `npm run dist:linux` | Bangun direktori aplikasi Linux x64 dan periksa isi paket |
| `npm run dist:win` | Bangun installer NSIS x64 melalui Electron Builder tanpa publikasi |
| `npm run check:linux` atau `npm run check:win` | Cocokkan paket dengan sumber dan jalankan uji mesin di sistem target |

Di komputer pengembangan Windows x64, buka PowerShell di direktori proyek dan jalankan `.\scripts\build-windows.ps1`. Skrip memasang dependensi, menguji aplikasi, lalu membangun serta memeriksa installer. Gunakan parameter `-Terpasang` jika runtime dan dependensi sudah lengkap. Pembuatan paket pertama memerlukan unduhan alat build. Hasilnya disimpan di `release/`.

Catatan lisensi komponen yang dibundel tersedia di [assets/NOTICE.txt](assets/NOTICE.txt).
