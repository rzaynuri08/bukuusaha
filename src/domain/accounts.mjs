export const accounts = {
  '1101': 'Kas tunai', '1102': 'Bank', '1103': 'Dompet digital',
  '1201': 'Piutang usaha', '1202': 'Uang muka pembelian', '1203': 'Refund dari penjual',
  '1301': 'Bahan baku', '1302': 'Barang jadi', '1303': 'Pekerjaan dalam proses',
  '1401': 'Peralatan', '1499': 'Aset lain',
  '2101': 'Utang usaha', '2102': 'Pinjaman', '2103': 'DP pelanggan', '2104': 'Refund terutang',
  '3101': 'Ekuitas awal', '3102': 'Setoran modal', '3103': 'Prive', '3201': 'Saldo laba',
  '4101': 'Penjualan barang', '4102': 'Percetakan', '4103': 'Jasa desain',
  '4104': 'Maklon', '4105': 'Biaya tambahan', '4191': 'Diskon', '4192': 'Retur penjualan',
  '4201': 'Komisi', '4202': 'Pendapatan bunga', '4203': 'Selisih persediaan', '4299': 'Pendapatan lain',
  '5101': 'HPP barang', '5102': 'HPP produksi', '5103': 'Jasa langsung', '5104': 'HPP maklon',
  '6101': 'Tinta', '6102': 'Listrik', '6103': 'Sewa', '6104': 'Gaji', '6105': 'Administrasi',
  '6106': 'Internet', '6107': 'Transportasi', '6108': 'Perawatan mesin', '6109': 'Kerugian bahan',
  '6110': 'Bunga pinjaman', '6111': 'Cairan pembersih', '6112': 'Selisih retur pembelian',
  '6199': 'Beban lainnya'
}

export const stockAccount = { material: '1301', goods: '1302' }
export const salesAccount = { goods: '4101', print: '4102', service: '4103', vendor: '4104' }
export const cogsAccount = { goods: '5101', print: '5102', service: '5103', vendor: '5104' }
export const billAccount = { ar: '1201', ap: '2101', loan: '2102', fromVendor: '1203', toBuyer: '2104' }
export const billNames = { ar: 'Piutang', ap: 'Utang', loan: 'Pinjaman', fromVendor: 'Refund masuk', toBuyer: 'Refund keluar' }
export const incoming = type => ['ar', 'fromVendor'].includes(type)
export const prefixes = {
  opening: 'SAL', sale: 'INV', order: 'ORD', purchase: 'PUR', shipment: 'SHP', receipt: 'REC', stage: 'TAH', consume: 'PAK',
  pay: 'PAY', advance: 'DP', deliver: 'KRM', vendor: 'MKN', cost: 'BIA', waste: 'GGL',
  cancelOrder: 'BTL', cancelPurchase: 'BLS', saleReturn: 'SR', purchaseReturn: 'PR',
  income: 'INC', expense: 'EXP', capital: 'MOD', draw: 'PRV', transfer: 'TRF', manualBill: 'TAG',
  adjust: 'ADJ', count: 'SO', reverse: 'REV', revision: 'RVS', vendorStage: 'VMK'
}
export const labels = {
  opening: 'Saldo awal', sale: 'Penjualan langsung', order: 'Pesanan', purchase: 'Pembelian',
  shipment: 'Pengiriman pembelian', receipt: 'Penerimaan barang', stage: 'Tahap pekerjaan', consume: 'Pemakaian bahan', advance: 'Uang muka',
  pay: 'Pembayaran tagihan', deliver: 'Penyerahan', cost: 'Biaya pekerjaan', vendor: 'Pesanan maklon',
  waste: 'Gagal cetak', cancelOrder: 'Pembatalan pesanan', cancelPurchase: 'Pembatalan sisa',
  saleReturn: 'Retur penjualan', purchaseReturn: 'Retur pembelian', income: 'Pemasukan lain',
  expense: 'Pengeluaran', capital: 'Setoran modal', draw: 'Prive', transfer: 'Transfer',
  manualBill: 'Tagihan manual', adjust: 'Penyesuaian stok', count: 'Stok opname', reverse: 'Pembalikan',
  revision: 'Revisi desain', vendorStage: 'Tahap maklon'
}
export const stageNames = {
  new: 'Masuk', processing: 'Dikerjakan', design: 'Desain', approval: 'Menunggu persetujuan',
  revision: 'Revisi', approved: 'Disetujui', print: 'Cetak', finishing: 'Finishing', ready: 'Siap diambil',
  delivered: 'Diserahkan', ordered: 'Dipesan', shipping: 'Dalam pengiriman',
  partial: 'Diterima sebagian', received: 'Diterima seluruhnya', closed: 'Sisa dibatalkan',
  confirmed: 'Dikonfirmasi', cancelled: 'Dibatalkan', reversed: 'Dibalik'
}
