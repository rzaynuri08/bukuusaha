import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, date, due, account, party, line } from './fixture.mjs'
import { outstanding, paymentState } from '../src/domain/trade-report.mjs'
import { itemData } from '../src/domain/pricing.mjs'
import { report, reconcile, dashboard } from '../src/domain/reports.mjs'

const feb = '2026-02-02',
  march = '2026-03-09',
  april = '2026-04-01'
const at = (db, type, from, until = from, filter = {}) => report(db, { type, from, until, ...filter })
function total(r, heading) {
  const i = r.columns.indexOf(heading)
  assert.notEqual(i, -1, heading)
  return r.rows.reduce((sum, row) => sum + (row[i] || 0), 0)
}

test('Retur dan pembalikan bulan berikutnya mengikuti tanggal jurnal serta biaya historis', t => {
  const { db, buy, sell, exec, goods, design, stat } = fixture(t)
  buy(goods, 10, 11000)
  const sale = sell(goods, 5, 15000, {
    lines: [line(goods, 5, 15000), line(design, 1, 50000)],
    discount: 5000,
    surcharge: 3000,
    paid: 123000
  })
  const credit = exec('saleReturn', {
    date: feb,
    docId: sale.docId,
    index: 0,
    qty: 2,
    reason: 'Ukuran tidak sesuai'
  })
  exec('reverse', { date: march, eventId: credit.id, reason: 'Salah referensi' })
  exec('reverse', { date: april, eventId: sale.id, reason: 'Salah penjualan' })
  for (const d of [date, feb, march, april]) {
    const sales = at(db, 'sales', d)
    const ranking = at(db, 'best', d)
    const actual = stat(d, d)
    assert.equal(total(sales, 'Bersih'), actual.revenue, d)
    assert.equal(total(sales, 'HPP'), actual.cogs, d)
    assert.equal(total(sales, 'Laba kotor'), actual.gross, d)
    assert.equal(total(ranking, 'Omzet bersih'), actual.revenue, d)
    assert.equal(total(ranking, 'HPP'), actual.cogs, d)
    assert.ok(reconcile(db, d).ok)
  }
  assert.equal(total(at(db, 'sales', date), 'Dibayar dok.'), 123000)
  assert.equal(total(at(db, 'sales', feb), 'HPP'), -22000)
  assert.equal(total(at(db, 'sales', date, april), 'Bersih'), 0)
  assert.equal(at(db, 'sales', date, april, { itemId: design.id }).rows.length, 2)
  assert.equal(at(db, 'best', date, april).rows.length, 0)
})

test('Pembelian membedakan tanggal pesan dari tanggal penerimaan, retur, dan koreksi', t => {
  const { db, buy, exec, goods, stat } = fixture(t)
  const p = buy(goods, 10, 20000, {
    receive: false,
    discount: 10000,
    freight: 15000,
    service: 2000,
    paid: 207000
  })
  exec('receipt', { date: feb, docId: p.docId, receipts: [{ index: 0, qty: 4 }] })
  exec('receipt', { date: march, docId: p.docId, receipts: [{ index: 0, qty: 6 }] })
  exec('purchaseReturn', {
    date: april,
    docId: p.docId,
    index: 0,
    qty: 3,
    reason: 'Kemasan rusak',
    refund: 62100,
    account
  })
  for (const d of [date, feb, march, april]) {
    const purchases = at(db, 'purchases', d)
    assert.equal(total(purchases, 'Diterima neto'), stat(d, d).purchased, d)
    assert.ok(reconcile(db, d).ok)
  }
  assert.equal(total(at(db, 'purchases', feb), 'Diterima neto'), 82800)
  assert.equal(total(at(db, 'purchases', april), 'Diterima neto'), -62100)
  const all = at(db, 'purchases', date, april)
  assert.equal(total(all, 'Dibayar dok.'), 207000)
  assert.equal(total(all, 'Refund dok.'), 62100)
  assert.equal(total(all, 'Sisa dok.'), 0)
  assert.equal(total(all, 'Diterima neto'), 144900)
})

test('Umur tagihan memakai tanggal akhir dan sisa historis', t => {
  const { db, exec, sell, design, bill } = fixture(t)
  const r = sell(design, 1, 200000, { paid: 50000, party, due })
  exec('pay', { date: march, billId: bill(r).id, amount: 100000, account })
  exec('pay', { date: april, billId: bill(r).id, amount: 50000, account })
  assert.equal(total(at(db, 'age', date), 'Belum lewat'), 150000)
  assert.equal(total(at(db, 'age', feb), '1–30 hari'), 150000)
  assert.equal(total(at(db, 'age', march), '31–60 hari'), 50000)
  assert.equal(at(db, 'age', april).rows.length, 0)
})

test('Refund tunai ditolak jika seluruh retur sudah mengurangi piutang', t => {
  const { db, sell, exec, design, stat } = fixture(t)
  const r = sell(design, 1, 200000, { paid: 0, party, due })
  assert.throws(
    () => exec('saleReturn', { docId: r.docId, index: 0, qty: 1, reason: 'Batal', refund: 1000, account }),
    /melebihi/
  )
  assert.equal(stat().ar, 200000)
  assert.equal(db.list('events', { kind: 'saleReturn' }).length, 0)
})

test('Saldo pembukaan bukan arus kas periode. Transfer antar akun hanya mengurangi biaya', t => {
  const { db, exec, stat } = fixture(t)
  exec('transfer', { account, to: '1102', amount: 1000000, fee: 2500 })
  const totals = stat()
  assert.equal(totals.cashStart, 5000000)
  assert.equal(totals.cashTotal, 4997500)
  assert.equal(totals.cashChange, -2500)
  const flow = at(db, 'cash', date)
  assert.equal(flow.rows[0][3], 5000000)
  assert.equal(flow.rows.at(-2)[3], -2500)
  assert.equal(flow.rows.at(-1)[3], 4997500)
  assert.equal(db.daily(date, date)[0].cash, -2500)
  const bank = at(db, 'cash', date, date, { account: '1102' })
  assert.equal(bank.rows.at(-2)[3], 1000000)
})

test('Rekonsiliasi mendeteksi dua ketidakseimbangan yang saling menutup', t => {
  const { db, exec } = fixture(t)
  const a = exec('capital', { amount: 15000, account })
  const b = exec('capital', { amount: 15000, account })
  const change = db.handle.prepare(
    "UPDATE ledger SET data=json_set(data,'$.debit',debit+?) WHERE eventId=? AND cash=1"
  )
  change.run(400, a.id)
  change.run(-400, b.id)
  const r = reconcile(db)
  assert.equal(r.checks.jurnal, 0)
  assert.equal(r.checks.neraca, 0)
  assert.equal(r.checks.jurnalBermasalah, 2)
  assert.equal(r.ok, false)
})

test('Rekonsiliasi memeriksa seluruh rantai stok, penanda kas dan rincian tagihan', t => {
  const { db, buy, sell, goods } = fixture(t)
  const first = buy(goods, 10, 1000)
  const second = sell(goods, 5, 1200, { paid: 2500, due, party })
  db.handle.prepare("UPDATE moves SET data=json_set(data,'$.qty',qty+1) WHERE eventId=?").run(first.id)
  db.handle.prepare("UPDATE bills SET data=json_set(data,'$.left',10) WHERE docId=?").run(second.docId)
  db.handle
    .prepare("UPDATE ledger SET data=json_set(data,'$.cash',0) WHERE eventId=? AND cash=1")
    .run(second.id)
  const r = reconcile(db)
  assert.equal(r.checks.stok, 0)
  assert.equal(r.checks.rantaiStok, 2)
  assert.equal(r.checks.tagihan, 1)
  assert.equal(r.checks.kas, -2500)
  assert.equal(r.ok, false)
})

test('Retur pembelian sebagian menjaga sisa pesanan dan refund terpisah', t => {
  const { db, buy, exec, goods, doc, stat } = fixture(t)
  const p = buy(goods, 10, 20000, { receive: false, paid: 100000, party, due })
  exec('receipt', { docId: p.docId, receipts: [{ index: 0, qty: 4 }] })
  exec('purchaseReturn', {
    docId: p.docId,
    index: 0,
    qty: 2,
    reason: 'Rusak',
    refund: 15000,
    account,
    party,
    due
  })
  assert.equal(stat().prepaid, 20000)
  assert.equal(stat().ar, 25000)
  assert.equal(outstanding(doc(p)), 100000)
  assert.equal(paymentState(doc(p)), 'Sebagian')
  exec('receipt', { docId: p.docId, receipts: [{ index: 0, qty: 6 }], paid: 70000, account, party, due })
  assert.equal(stat().ap, 30000)
  assert.equal(outstanding(doc(p)), 30000)
  assert.equal(db.documents({ type: 'purchase', filter: 'unpaid' }).length, 1)
  const ap = db.list('bills', { type: 'ap' })[0]
  exec('pay', { billId: ap.id, amount: 30000, account })
  assert.equal(paymentState(doc(p)), 'Lunas')
  assert.equal(stat().ar, 25000)
  assert.equal(stat().ap, 0)
  assert.equal(db.documents({ type: 'purchase', filter: 'unpaid' }).length, 0)
})

test('Aliran dari perubahan ekuitas dan neraca ke buku besar yang memuat saldo awal serta akhir', t => {
  const { db, exec, stat, sell, design } = fixture(t)
  exec('transfer', { account, to: '1102', amount: 1000000, fee: 2500 })
  exec('capital', { date: feb, account, amount: 200000 })
  exec('draw', { date: feb, account, amount: 50000 })
  sell(design, 1, 75000, { date: feb })
  const first = at(db, 'equity', date)
  const second = at(db, 'equity', feb)
  assert.deepEqual(first.rows[0], ['Ekuitas awal periode', 5000000])
  assert.deepEqual(first.rows.at(-1), ['Ekuitas akhir periode', 4997500])
  assert.deepEqual(second.rows[0], ['Ekuitas awal periode', 4997500])
  assert.deepEqual(second.rows.at(-2), ['Perubahan bersih', 225000])
  assert.equal(second.rows.at(-1)[1], stat().equity)
  assert.ok(at(db, 'balance', feb).links.includes('account:' + account))
  const ledger = at(db, 'ledger', feb, feb, { account })
  assert.equal(ledger.rows[0].at(-1), 3997500)
  assert.equal(ledger.rows.at(-1).at(-1), 4222500)
  assert.deepEqual(ledger.links.slice(1, -1).filter(Boolean).length, 3)
  assert.equal(at(db, 'ledger', feb, feb, { account, query: 'Nomor tidak ada' }).rows.length, 0)
})

test('Riwayat stok menyimpan satuan, kode dan nilai sebelum item dialihkan ke bahan tanpa stok', t => {
  const { db, buy, sell, exec, goods } = fixture(t)
  buy(goods, 20, 300)
  sell(goods, 20, 500, { date: feb })
  exec('item', { ...itemData(goods), kind: 'supply', unit: 'pak', code: 'NEW-01', name: 'Bahan lain' })
  const past = at(db, 'inventory', date, date, { itemId: goods.id })
  assert.deepEqual(past.rows, [[goods.code, goods.name, goods.unit, '20', 300, 6000]])
  assert.deepEqual(past.links, ['stock:' + goods.id])
  assert.equal(at(db, 'inventory', feb, feb, { itemId: goods.id }).rows.length, 0)
  assert.equal(at(db, 'moves', date, feb, { itemId: goods.id }).rows.length, 2)
  assert.ok(reconcile(db, date).ok)
})

test('Dashboard membedakan penjualan dari antrean desain dan membuka produk yang tepat', t => {
  const { db, design, exec, sell } = fixture(t)
  const order = exec('order', { lines: [line(design)], title: 'Desain undangan', deadline: due })
  sell(design, 3, 40000)
  const stats = dashboard(db, date, date)
  assert.equal(stats.design.length, 1)
  assert.equal(stats.design[0].id, order.docId)
  assert.equal(stats.leaders.length, 1)
  assert.equal(stats.leaders[0].id, design.id)
  assert.equal(stats.leaders[0].net, 120000)
  assert.equal(stats.leaders[0].qty, '3')
})
