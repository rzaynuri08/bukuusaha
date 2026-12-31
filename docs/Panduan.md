# Panduan pemilik usaha

Gunakan angka contoh di sini untuk pembukuan latihan yang terpisah. Untuk usaha yang sudah berjalan, awali dengan saldo kas, stok dan tagihan yang benar pada tanggal pembukaan. Simpan cadangan sebelum mencoba pemulihan atau mengunci periode.

## 1. Siapkan pembukuan

1. Buka BukuUsaha. Masukkan nama usaha dan tanggal mulai pembukuan. Jika memiliki cadangan, gunakan **Pulihkan cadangan**.
2. Biarkan **Gunakan katalog awal** aktif untuk mencoba produk HVS, tinta, print, banner, desain, amplop dan cetak vendor. Sesuaikan tarif dan bahan di **Produk & jasa** sebelum berjualan.
3. Buka **Pengaturan → Profil usaha** untuk mengisi pemilik, telepon, alamat dan logo. Tambahkan bank atau dompet digital melalui **Akun & kategori** jika diperlukan.
4. Pilih **Isi saldo awal** dari Dashboard atau profil. Isi kas per akun, stok dalam satuan dasar beserta **nilai total**, serta setiap utang atau piutang lama dengan nama dan jatuh tempo. Pilih **Periksa saldo**.
5. Cocokkan ekuitas awal dengan aset dikurangi kewajiban. Konfirmasi satu kali. Saldo awal tidak menambah omzet hari itu.

Masukkan nominal rupiah sebagai angka bulat tanpa pemisah ribuan, misalnya `75000`. Jumlah dan ukuran dapat memakai koma desimal hingga empat digit. Angka yang telah disimpan ditampilkan dalam format rupiah Indonesia.

## 2. Beli satu rim dan cetak sepuluh lembar

Contoh ini dimulai dengan kas Rp1.000.000 dan stok kosong. Gunakan katalog awal.

1. Buka **Pembelian → Pembelian baru**. Cari `BHN-01` atau HVS A4.
2. Klik nama baris HVS, aktifkan **Beli per rim**, periksa isi 500 lembar dan jumlah 1. Isi harga beli Rp75.000 per rim. Periksa harga setelah mengganti isi kemasan.
3. Pilih **Diterima seluruhnya**, **Lunas** dan **Kas tunai**, kemudian konfirmasi. Persediaan bertambah 500 lembar dengan biaya Rp150 per lembar.
4. Tekan `F2`, ketik `PR-02`, tekan `Enter` dan masukkan jumlah `10`. Harga jual bawaan Rp2.000 per lembar. Periksa kebutuhan HVS. Klik nama baris untuk menyesuaikan bahan aktual bila diperlukan.
5. Pilih **Lunas** dan akun penerimaan, lalu tekan `F8`. Jika menerima uang tunai Rp50.000, gunakan **Nominal** dan isi `50000`. Kembalian Rp30.000.
6. Buka kembali nomor `INV-…` untuk mencetak atau menyimpan PDF. Mencetak ulang tidak mencatat penjualan baru.

Untuk penjualan dan pesanan, pilih **Thermal 80 mm** (bawaan), **Thermal 58 mm** atau **A4** di sebelah tombol **PDF** dan **Cetak**. Aplikasi mengingat ukuran terakhir di komputer ini. Panjang struk mengikuti isinya. Saat mencetak, pilih printer yang sesuai, samakan lebar gulungan di pengaturan printer dan gunakan skala 100%. Laporan tetap memakai A4.

| Pemeriksaan | Setelah pembelian | Setelah penjualan |
| --- | ---: | ---: |
| Kas tunai | Rp925.000 | Rp945.000 |
| HVS A4 | 500 lembar | 490 lembar |
| Nilai stok | Rp75.000 | Rp73.500 |
| Omzet | Rp0 | Rp20.000 |
| HPP | Rp0 | Rp1.500 |
| Laba kotor | Rp0 | Rp18.500 |

Tinta masuk beban saat pembelian diterima. Estimasi tinta Rp300 per lembar hanya mengubah simulasi margin menjadi Rp15.500 untuk sepuluh lembar. Hindari mencatat pembelian tinta yang sama lagi di pengeluaran kas.

**Bila stok kurang**, periksa penerimaan barang dan jumlah aktual. Simpan transaksi sebagai draf untuk melanjutkannya dari halaman Penjualan, Pesanan atau Pembelian. Draf tidak mengubah laporan.

## 3. Penjualan dengan piutang

Penjualan tunai tidak memerlukan data pelanggan. Untuk jasa senilai Rp200.000 yang baru dibayar Rp50.000, pilih **Nominal**, isi `50000` dan pilih akun penerimaan. Ketika ada sisa, masukkan nama pihak yang berutang dan tanggal jatuh tempo. Telepon opsional.

Sesudah konfirmasi, omzet bertambah Rp200.000, kas bertambah Rp50.000 dan piutang Rp150.000. Cari nomor transaksi atau nama di **Utang & piutang**, pilih **Terima** dan isi pembayaran pokok. Pelunasan Rp150.000 menambah kas dan menutup tagihan. Omzet tetap Rp200.000. Periksa nomor dokumen jika dua pihak mempunyai nama sama.

## 4. Pembelian daring dan kiriman terpisah

Gunakan **Dipesan** atau **Dalam pengiriman** saat barang belum datang. Rincian penjual, toko, marketplace, nomor pesanan dan resi dapat diisi langsung. Pembayaran sebelum penerimaan masuk uang muka pembelian. Gunakan **Perbarui kiriman** jika nomor resi atau faktur baru tersedia.

Misalnya, 10 unit seharga Rp20.000 per unit, diskon Rp10.000, ongkir Rp15.000 dan layanan terkait Rp2.000 menghasilkan total Rp207.000. Setelah dibayar lunas, stok masih kosong.

- Kiriman pertama berisi 4 unit. Buka nomor `PUR-…`, pilih **Terima barang**, isi 4 dan konfirmasi. Persediaan bertambah Rp82.800. Sisa uang muka Rp124.200.
- Terima 6 unit pada kiriman kedua. Nilai persediaan kumulatif Rp207.000 dan uang muka habis.
- Jika barang diterima secara kredit, masukkan nama kreditur dan jatuh tempo. Bayar dari **Utang & piutang**. Catat bunga di kolom tersendiri.
- Jika penjual membatalkan sisa pesanan, pilih **Batalkan sisa**. Isi refund sesuai uang yang sudah kembali. Sisa hak refund dapat ditelusuri melalui tagihan. Gunakan **Retur** untuk barang yang sudah diterima.

## 5. Pesanan desain, produksi dan DP

1. Pilih **Pesanan → Pesanan baru**. Masukkan pemesan, WhatsApp, tenggat, judul dan brief sesuai kebutuhan.
2. Tambahkan `BN-01`, isi panjang `300` cm, lebar `200` cm dan jumlah `2`. Pada tarif Rp25.000/m², luas tagihan gabungan 12 m² menghasilkan Rp300.000. Tambahkan satu `DS-01` senilai Rp50.000.
3. Pilih **Sebagian**, masukkan DP Rp150.000 dan akun penerimaan. Setelah pesanan tersimpan, DP tercatat Rp150.000 dan omzet dari pesanan ini masih nol.
4. Gunakan **Ubah tahap** untuk mengikuti progres. Catat pemakaian nyata melalui **Pakai bahan**. Untuk banner katalog awal, tambahkan bahan sendiri sesuai media yang digunakan. Ukuran penagihan dan pemakaian bahan dapat berbeda. Catat revisi berbayar sesudah memperoleh persetujuan.
5. Tambahkan pekerjaan vendor atau biaya langsung dari rincian pesanan bila ada. Biaya vendor dicatat saat pekerjaannya diterima. Pelunasan utang vendor dilakukan melalui tagihan.
6. **Siap diambil** menyatakan pekerjaan telah siap. Saat hasil benar-benar diserahkan, klik **Serahkan**. Bila belum ada uang tambahan, isi pembayaran tambahan `0` lalu lengkapi nama dan jatuh tempo.
7. Omzet kini Rp350.000 dan piutang Rp200.000. Biaya produksi dalam proses berpindah ke HPP. Selesaikan pelunasan di **Utang & piutang**.

Jika pesanan batal, cantumkan alasan dan pengembalian DP yang sudah dibayar. Sisa refund tetap terlacak. Bahan yang benar-benar digunakan tidak otomatis kembali ke gudang.

## 6. Persediaan, opname dan gagal cetak

- Di **Produk & jasa**, masukkan kode unik, satuan, harga, kategori, batas minimum dan kemasan. Bahan terukur bisa menjadi komposisi produk cetak. Gunakan jenis tinta untuk pembelian tinta.
- Di **Persediaan**, buka kartu stok untuk menelusuri jumlah awal, masuk, keluar, biaya dan saldo. Perubahan harga referensi tidak mengubah HPP historis.
- Mulai opname untuk item yang akan dihitung, isi jumlah fisik dan alasan selisih. Jika muncul mutasi baru, periksa ulang saldo sebelum mengonfirmasi. Draf opname belum mengubah persediaan.
- Pada gagal cetak, gunakan pemakaian yang sudah tercatat bila bahan sebelumnya sudah keluar. Pilih pembebanan produksi atau kerugian. Catat hanya lembar tambahan yang benar-benar dipakai untuk mencetak ulang.
- Jika tanggal transaksi mendahului mutasi yang memengaruhi rata-rata, aplikasi menampilkan dokumen yang menghalangi. Periksa urutan mutasi sebelum membuat koreksi.

## 7. Kas, koreksi dan tutup hari

Gunakan **Kas & bank** untuk beban operasional, pemasukan lain, modal, prive dan transfer. Untuk transfer Rp1.000.000 dengan biaya Rp2.500, periksa pengurangan sumber Rp1.002.500 dan penambahan tujuan Rp1.000.000. Hanya biaya administrasi memengaruhi laba.

1. Tetapkan periode di Dashboard. Cocokkan kas dan bank dengan saldo nyata, periksa pekerjaan jatuh tempo, tagihan belum lunas, stok minimum dan transaksi terakhir.
2. Di **Laporan**, buka angka akun untuk membaca buku besar atau telusuri nomor dokumen. Gunakan **Periksa rekonsiliasi** pada laporan keuangan. Hasil ekspor mengikuti filter dan mencakup semua halaman.
3. Untuk salah input, buka dokumen dan riwayatnya. **Balik transaksi** membalik kejadian aktif terakhir dengan alasan wajib. Selesaikan transaksi bergantung lebih dahulu. Setelah dokumen pokok dibalik, pilih **Buat pengganti** untuk menyimpan hubungannya.
4. Untuk retur, pilih dokumen asal, item, jumlah dan alasan. Nyatakan kondisi rusak jika barang tidak layak jual. Periksa piutang atau utang yang berkurang sebelum mengisi refund tunai.
5. Buat dan periksa cadangan. **Pengaturan → Periode** dapat mengunci tanggal yang sudah ditinjau. Penguncian bersifat permanen di versi ini dan menghalangi pembalikan atas periode tersebut.

## 8. Cadangan dan pindah komputer

1. Buka **Pengaturan → Cadangan & pemulihan**. Pilih **Ubah** untuk menetapkan folder otomatis atau **Pilih folder lain…** untuk satu salinan manual. Gunakan media lokal dengan ruang cukup.
2. Bawaan aplikasi mencadangkan setiap hari, mengompres arsip dan menyimpan 30 cadangan otomatis yang berhasil. Jadwal terlewat diperiksa saat aplikasi dibuka. Opsi saat keluar dan penyertaan file pekerjaan otomatis diatur terpisah. Cadangan manual dipertahankan.
3. Aktifkan **Sertakan file pekerjaan** jika desain juga ingin dibawa. Periksa perkiraan ukuran dan jumlah berkas hilang. File yang semula ditautkan dapat dibawa jika isinya disertakan. Tautkan ulang berkas yang hilang sebelum mencadangkan jika diperlukan.
4. Klik **Cadangkan sekarang**. Tunggu pemberitahuan berhasil dan lihat riwayat sebelum melepas media. Simpan salinan berkala di perangkat kedua. Arsip belum dienkripsi.
5. Di komputer tujuan, buka versi BukuUsaha yang sesuai dan pilih **Pulihkan cadangan**. Pilih berkas `.bku`, periksa nama usaha, tanggal serta daftar lampiran yang dikecualikan. Gunakan hanya cadangan yang asalnya diketahui.
6. Konfirmasi setelah memastikan data tujuan yang akan diganti. Bila ada pembukuan aktif, aplikasi membuat salinan pengaman terlebih dahulu. Kegagalan membuat salinan tersebut menghentikan pemulihan.
7. Cocokkan kas, tagihan, nilai stok, nomor transaksi, lampiran dan rekonsiliasi. Pilih lokasi cadangan untuk komputer baru. Lanjutkan transaksi hanya pada satu komputer aktif.

**Batas berkas** saat ini adalah 5 MiB untuk logo, 12 MiB untuk gambar produk, 30 MiB untuk bukti dan 512 MiB per file pekerjaan. Format gambar meliputi PNG dan JPEG. Bukti juga dapat berbentuk PDF. File pekerjaan dapat berbentuk PDF, PNG, JPEG, SVG, CDR, PSD, AI atau ZIP dan dibuka melalui aplikasi terkait setelah konfirmasi. Pemulihan memeriksa basis data hingga 4 GiB dan keseluruhan data hasil ekstraksi hingga 16 GiB.
