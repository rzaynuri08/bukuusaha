import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture, date, due, account, party, cash, line } from './fixture.mjs'
import { Q, allocate, portion, quantity, units, day, money } from '../src/domain/numbers.mjs'
import { itemData, quote, simulate } from '../src/domain/pricing.mjs'
import { report, reportTitles, reconcile, dashboard, billsAt } from '../src/domain/reports.mjs'
import { Memory } from './memory.mjs'

test('TC-01 · pembukuan baru dan ekuitas awal satu kali', t => {
  const { exec, db, stat, goods } = fixture(t, { open: false })
  const open = exec('opening', {
    cash: [cash],
    stocks: [{ itemId: goods.id, qty: 2, value: 15000 }],
    bills: [
      { type: 'ap', party, due, amount: 7000 },
      { type: 'ar', party, due, amount: 6000 }
    ]
  })
  assert.equal(db.get('docs', open.docId).total, 5014000)
  assert.equal(stat().equity, 5014000)
  assert.throws(() => exec('opening'), /telah/)
  assert.throws(() => exec('init', { name: 'Timpa', start: date }), /sudah/)
  assert.equal(stat().profit, 0)
})

test('TC-02, 10, 12 · rim, pemakaian, tinta, kembalian dan tanpa pelanggan', t => {
  const { buy, sell, stock, paper, color, ink, db, doc, stat } = fixture(t)
  buy(paper, 1, 75000, { lines: [{ ...line(paper, 1, 75000), pack: true }] })
  assert.equal(stock(paper).qty, 500 * Q)
  const result = sell(color, 10, 2000, { paid: 50000, party: 'Tidak disimpan' })
  assert.equal(result.change, 30000)
  assert.equal(doc(result).party, '')
  assert.equal(db.list('bills').length, 0)
  assert.equal(stock(paper).qty, 490 * Q)
  buy(ink, 1, 340000)
  sell(color, 90, 2000)
  assert.equal(stat().expenses, 340000)
  assert.equal(stat().cogs, 15000)
  assert.equal(stock(ink).qty, 0)
  const margin = simulate(doc(result).lines, id => stock({ id }))
  assert.equal(margin.margin, 15500)
  assert.equal(margin.ink, 3000)
  assert.equal(stat().profit, 200000 - 15000 - 340000)
})

test('TC-03, 04, 13 · desain kredit, cicilan dan lunas tanpa pendapatan baru', t => {
  const { design, sell, exec, bill, db, stat } = fixture(t)
  assert.throws(() => sell(design, 1, 200000, { paid: 50000 }), /Nama pihak/)
  const r = sell(design, 1, 200000, { paid: 50000, party, due })
  assert.equal(bill(r).left, 150000)
  const cashBefore = stat().cashTotal
  const billId = bill(r).id
  exec('pay', { account, billId, amount: 50000 })
  assert.equal(bill(r).left, 100000)
  assert.throws(() => exec('pay', { account, billId, amount: 100001 }), /melebihi/)
  exec('pay', { account, billId, amount: 100000, date: due })
  assert.equal(stat().cashTotal - cashBefore, 150000)
  assert.equal(stat().revenue, 200000)
  assert.equal(stat(due, due).revenue, 0)
  assert.equal(billsAt(db, date)[0].left, 100000)
  assert.equal(stat().ar, 0)
  assert.equal(db.list('moves').length, 0)
})

test('TC-05 · belanja langsung tanpa supplier dan harga rata-rata', t => {
  const { buy, goods, stock, stat, doc } = fixture(t)
  const r = buy(goods, 10, 10000)
  assert.equal(stat().cashTotal, cash.amount - 100000)
  assert.equal(stock(goods).value, 100000)
  assert.equal(doc(r).stage, 'received')
  assert.equal(doc(r).party, '')
})

test('TC-06, 07 · pengiriman terpisah, proporsi diskon dan ongkir', t => {
  const { buy, goods, stock, stat, exec } = fixture(t)
  const { docId } = buy(goods, 10, 20000, {
    receive: false,
    paid: 207000,
    discount: 10000,
    freight: 15000,
    service: 2000
  })
  assert.equal(stock(goods).qty, 0)
  assert.equal(stat().prepaid, 207000)
  const receive = qty => exec('receipt', { docId, receipts: [{ index: 0, qty }] })
  receive(4)
  assert.equal(stock(goods).value, 82800)
  assert.equal(stat().prepaid, 124200)
  assert.throws(() => receive(7), /melebihi/)
  receive(6)
  assert.equal(stock(goods).value, 207000)
  assert.equal(stat().prepaid, 0)
  assert.throws(() => receive(1), /tidak dapat/)
})

test('TC-08 · pembelian kredit dan bunga pinjaman terpisah', t => {
  const { buy, goods, stat, bill, exec } = fixture(t)
  const r = buy(goods, 10, 20000, { party, due, paid: 0 })
  exec('pay', { billId: bill(r).id, amount: 90000, interest: 1000, account })
  assert.equal(stat().ap, 110000)
  assert.equal(stat().expenses, 1000)
  assert.equal(stat().cashTotal, cash.amount - 91000)
})

test('TC-09 · HPP rata-rata dan biaya historis', t => {
  const { buy, sell, exec, goods, stock, stat } = fixture(t)
  buy(goods, 10, 10000)
  buy(goods, 10, 12000)
  sell(goods, 5, 15000)
  exec('item', { ...itemData(goods), cost: 99999 })
  assert.equal(stat().revenue, 75000)
  assert.equal(stat().cogs, 55000)
  assert.equal(stat().gross, 20000)
  assert.equal(stock(goods).qty, 15 * Q)
  assert.equal(stock(goods).value, 165000)
  sell(goods, 15, 1)
  assert.equal(stock(goods).value, 0)
})

test('TC-11 · stok habis di baris kedua tidak menyimpan sebagian transaksi', t => {
  const { buy, exec, goods, db, stock, stat } = fixture(t)
  buy(goods, 2, 1000)
  const before = stat()
  assert.throws(
    () => exec('sale', { lines: [line(goods, 1), line(goods, 2)], paid: 4500, account }),
    /tidak cukup/
  )
  assert.equal(stock(goods).qty, 2 * Q)
  assert.deepEqual(stat(), before)
  assert.equal(db.list('docs', { type: 'sale' }).length, 0)
})

test('TC-14, 15 · luas 12 m², DP, penyerahan, piutang dan pelunasan', t => {
  const { exec, banner, design, doc, stat, bill } = fixture(t)
  const r = exec('order', {
    lines: [{ ...line(banner, 2), length: 300, width: 200 }, line(design)],
    account,
    paid: 150000
  })
  assert.equal(doc(r).lines[0].billed, 12 * Q)
  assert.equal(doc(r).lines[0].gross, 300000)
  assert.equal(stat().dp, 150000)
  assert.equal(stat().revenue, 0)
  exec('stage', { docId: r.docId, stage: 'ready' })
  assert.equal(stat().revenue, 0)
  exec('deliver', { docId: r.docId, party, due })
  assert.throws(() => exec('deliver', { docId: r.docId, party, due }), /terbuka/)
  assert.equal(stat().dp, 0)
  assert.equal(stat().ar, 200000)
  exec('pay', { billId: bill(r).id, account, amount: 200000 })
  assert.equal(stat().revenue, 350000)
  assert.equal(stat().ar, 0)
})

test('TC-16, 29 · pemakaian aktual, gagal cetak dari WIP, tanpa mutasi ulang', t => {
  const { exec, buy, color, paper, stat, stock, doc } = fixture(t)
  buy(paper, 100, 150)
  const r = exec('order', { lines: [line(color, 10)] })
  const { docId } = r
  exec('consume', { docId, materials: [{ index: 0, itemId: paper.id, qty: 11 }] })
  assert.equal(stat().wip, 1650)
  const partId = doc(r).parts[0].id
  exec('waste', { docId, partId, reason: 'Warna', qty: 1 })
  assert.equal(stock(paper).qty, 89 * Q)
  assert.equal(stat().wip, 1500)
  assert.equal(stat().expenses, 150)
  exec('deliver', { docId, paid: 20000, account })
  assert.equal(stat().cogs, 1500)
  assert.equal(stat().wip, 0)
  assert.equal(stock(paper).qty, 89 * Q)
  assert.throws(() => exec('waste', { docId, partId, reason: 'Double', qty: 11 }), /melebihi/)
})

test('TC-17 · pembatalan DP, refund langsung dan tertunda', t => {
  const { exec, design, stat, bill } = fixture(t)
  for (const refund of [20000, 0]) {
    const r = exec('order', { lines: [line(design)], paid: 20000, account })
    exec('cancelOrder', { docId: r.docId, refund, account, reason: 'Tidak jadi' })
    assert.equal(stat().dp, 0)
    assert.equal(stat().revenue, 0)
    if (!refund) exec('pay', { billId: bill(r).id, account, amount: 20000 })
    assert.equal(stat().cashTotal, cash.amount)
  }
})

test('TC-18 · transfer antar akun, biaya, modal dan prive', t => {
  const { exec, stat } = fixture(t)
  exec('transfer', { account, to: '1102', amount: 1000000, fee: 2500 })
  assert.equal(stat().all[account], cash.amount - 1002500)
  assert.equal(stat().all['1102'], 1000000)
  exec('capital', { account, amount: 20000 })
  exec('draw', { account, amount: 16000 })
  assert.equal(stat().profit, -2500)
  assert.equal(stat().cashTotal, cash.amount + 1500)
  assert.throws(() => exec('transfer', { account, to: account, amount: 1 }), /berbeda/)
})

test('TC-19, 32 · urutan pembalikan, dokumen pengganti, audit dan penguncian', t => {
  const { exec, goods, sell, buy, stock, stat, db, doc } = fixture(t)
  const p = buy(goods, 10, 1500)
  const s = sell(goods, 5, 2000)
  const undo = r => exec('reverse', { eventId: r.id, reason: 'Kesalahan harga' })
  assert.throws(() => undo(p), /dipakai/)
  const reversed = undo(s)
  assert.equal(stat().revenue, 0)
  assert.equal(db.get('audit', reversed.id).reason, 'Kesalahan harga')
  assert.throws(() => undo(s), /dibalik/)
  undo(p)
  assert.equal(stock(goods).qty, 0)
  const replacement = buy(goods, 5, 1700, { replaces: p.docId })
  assert.equal(doc(replacement).replaces, p.no)
  assert.notEqual(replacement.no, p.no)
  exec('lock', { until: date })
  assert.throws(() => sell(goods, 1, 1000), /dikunci/)
  assert.throws(() => exec('reverse', { date: due, eventId: replacement.id, reason: 'Salah' }), /dikunci/)
})

test('TC-20 · idempoten, gagal setelah penyisipan jurnal, nomor tidak bocor', t => {
  const { db, exec, stat, design } = fixture(t)
  const id = randomUUID()
  const data = { account, paid: 50000, lines: [line(design)] }
  const a = exec('sale', data, id)
  assert.deepEqual(exec('sale', data, id), a)
  assert.throws(() => exec('sale', { ...data, paid: 100000 }, id), /sudah dipakai/)
  const before = stat()
  const put = db.put.bind(db)
  db.put = (table, row) => {
    put(table, row)
    if (table === 'ledger') throw Error('Gangguan disk')
  }
  assert.throws(() => exec('sale', data), /Gangguan disk/)
  db.put = put
  assert.deepEqual(stat(), before)
  assert.equal(db.list('docs', { type: 'sale' }).length, 1)
  assert.equal(exec('sale', data).no, 'INV-202601-0002')
})

test('TC-21 · laporan periode, data historis dan rekonsiliasi', t => {
  const { db, exec, design, stat } = fixture(t)
  exec('sale', { lines: [line(design)], account, paid: 25000, party, due })
  const billId = db.list('bills')[0].id
  exec('pay', { account, billId, date: due, amount: 25000 })
  const dash = dashboard(db, date, date)
  assert.equal(dash.ar, 25000)
  assert.equal(dash.profit, 50000)
  assert.equal(stat().assets, stat().liabilities + stat().equity)
  assert.ok(reconcile(db, due).ok)
  for (const type in reportTitles) {
    const r = report(db, { type, from: date, until: due })
    assert.equal(r.links.length, r.rows.length)
    assert.ok(
      r.rows.every(row => row.length === r.columns.length),
      type
    )
  }
})

test('TC-26 · retur, biaya historis, rusak, refund dan batas stok', t => {
  const { buy, exec, goods, sell, stat, stock, bill } = fixture(t)
  const p = buy(goods, 10, 1000)
  const s = sell(goods, 8, 2000, { paid: 8000, party, due })
  const giveBack = (qty, opts) =>
    exec('saleReturn', { docId: s.docId, index: 0, qty, reason: 'Ukuran', ...opts })
  giveBack(3)
  assert.equal(bill(s).left, 2000)
  assert.equal(stock(goods).qty, 5 * Q)
  giveBack(2, { damaged: true })
  assert.equal(stat().expenses, 2000)
  assert.equal(stat().revenue, 6000)
  assert.equal(stock(goods).qty, 5 * Q)
  assert.equal(stat().ap, 2000)
  assert.throws(() => giveBack(4), /melebihi/)
  assert.throws(
    () => exec('purchaseReturn', { docId: p.docId, index: 0, qty: 6, reason: 'Rusak' }),
    /tidak cukup/
  )
  exec('purchaseReturn', { docId: p.docId, index: 0, qty: 5, reason: 'Rusak' })
  assert.equal(stat().ar, 5000)
  assert.equal(stock(goods).value, 0)
})

test('TC-27 · opname membandingkan versi mutasi dan diposting sekali', t => {
  const { exec, stock, paper, buy, stat } = fixture(t)
  buy(paper, 100, 150)
  const lines = [{ itemId: paper.id, physical: 98, reason: 'Rusak' }]
  const { target: draftId } = exec('countDraft', { lines })
  assert.equal(stock(paper).qty, 100 * Q)
  exec('count', { draftId, lines })
  assert.equal(stock(paper).qty, 98 * Q)
  assert.equal(stat().expenses, 300)
  assert.throws(() => exec('count', { draftId, lines }), /Draf/)
  const next = exec('countDraft', { lines })
  buy(paper, 2, 180)
  assert.throws(() => exec('count', { draftId: next.target, lines }), /mutasi baru/)
  assert.equal(stock(paper).qty, 100 * Q)
})

test('TC-28 · maklon terutang, pelunasan biaya dan laba pesanan', t => {
  const { exec, vendor, stat, doc, bill } = fixture(t)
  const r = exec('order', { lines: [line(vendor, 1, 250000)] })
  const { docId } = r
  exec('vendor', { docId, party, index: 0, amount: 150000, freight: 20000 })
  const vendorId = doc(r).vendors[0].id
  assert.throws(() => exec('deliver', { docId, paid: 250000, account }), /vendor/)
  exec('vendorStage', { docId, stage: 'received', vendorId, paid: 50000, account, due })
  assert.equal(stat().wip, 170000)
  assert.equal(bill(r).left, 120000)
  exec('pay', { account, billId: bill(r).id, amount: 120000 })
  assert.equal(doc(r).paid, 0)
  exec('deliver', { docId, account, paid: 250000 })
  assert.equal(stat().gross, 80000)
  assert.equal(stat().wip, 0)
  assert.equal(stat().ap, 0)
})

test('Revisi, biaya tambahan yang disetujui, DP di dua akun dan biaya desainer', t => {
  const { exec, design, doc, stat } = fixture(t)
  const r = exec('order', {
    lines: [line(design)],
    payments: [
      { account, amount: 20000 },
      { account: '1102', amount: 10000 }
    ]
  })
  const data = { docId: r.docId, amount: 10000, index: 0, note: 'Ganti warna' }
  assert.throws(() => exec('revision', data), /persetujuan/)
  exec('revision', { ...data, approved: true })
  assert.equal(doc(r).total, 60000)
  exec('cost', { ...data, account, paid: 10000, costType: 'Desain' })
  exec('advance', { docId: r.docId, account, paid: 30000 })
  assert.equal(stat().dp, 60000)
  assert.equal(stat().revenue, 0)
  exec('deliver', { docId: r.docId })
  assert.equal(stat().gross, 50000)
})

test('Sisa pesanan belanja dibatalkan, hak refund bertahan hingga dibayar', t => {
  const { buy, exec, stat, bill, stock, goods } = fixture(t)
  const r = buy(goods, 10, 20000, { receive: false })
  exec('receipt', { docId: r.docId, receipts: [{ index: 0, qty: 4 }] })
  exec('cancelPurchase', { docId: r.docId, reason: 'Stok toko habis' })
  assert.equal(stat().prepaid, 0)
  assert.equal(stat().ar, 120000)
  assert.equal(stock(goods).value, 80000)
  exec('pay', { account, billId: bill(r).id, amount: 120000 })
  assert.equal(stat().ar, 0)
  assert.equal(stat().cashTotal, cash.amount - 80000)
})

test('Pesanan batal setelah produksi mengakui rugi tanpa mengembalikan bahan', t => {
  const { buy, exec, paper, black, stat, stock } = fixture(t)
  buy(paper, 20, 150)
  const { docId } = exec('order', { lines: [line(black, 4)] })
  exec('consume', { docId, materials: [{ index: 0, itemId: paper.id, qty: 4 }] })
  exec('cancelOrder', { docId, reason: 'Pelanggan membatalkan' })
  assert.equal(stock(paper).qty, 16 * Q)
  assert.equal(stat().wip, 0)
  assert.equal(stat().profit, -600)
})

test('Manual, bunga, pembayaran, kategori dan referensi unik', t => {
  const { exec, stat, bill } = fixture(t)
  const data = { type: 'loan', amount: 1000000, counter: account, reference: 'K-001', party, due }
  const r = exec('manualBill', data)
  assert.throws(() => exec('manualBill', data), /sudah dipakai/)
  exec('pay', { account, billId: bill(r).id, amount: 500000, interest: 2500 })
  const { target: category } = exec('category', { type: 'income', name: 'Komisi tambahan', account: '4201' })
  exec('income', { category, amount: 30000, account })
  exec('expense', { category: '6102', amount: 20000, account })
  assert.equal(stat().profit, 7500)
  assert.equal(stat().ap, 500000)
})

test('Pembalikan pembayaran membuka tagihan. Mutasi mundur diblokir dengan referensi', t => {
  const { exec, buy, sell, bill, goods, stat } = fixture(t)
  const p = buy(goods, 4, 2500, { date: due })
  assert.throws(() => sell(goods, 1, 5000), new RegExp(p.no))
  const r = sell(goods, 1, 5000, { date: due, party, due, paid: 0 })
  const payment = exec('pay', { account, billId: bill(r).id, amount: 5000, date: due })
  assert.throws(() => exec('reverse', { date: due, eventId: r.id, reason: 'Salah' }), /terkait/)
  exec('reverse', { date: due, eventId: payment.id, reason: 'Salah akun' })
  assert.equal(bill(r).left, 5000)
  exec('reverse', { date: due, eventId: r.id, reason: 'Salah penjualan' })
  assert.equal(stat().ar, 0)
  assert.equal(stat().inventory, 10000)
})

test('Pembulatan, dimensi, luas minimum dan alokasi senilai dokumen', t => {
  const { banner, design, db } = fixture(t)
  const a = { ...banner, step: 10 * Q, minSize: 2 * Q, minPrice: 10000 }
  const q = quote(
    {
      lines: [{ ...line(a), length: '101,5', width: 50 }, line(design)],
      discountMode: 'percent',
      discount: '12,5',
      surcharge: 1
    },
    id => (id === a.id ? a : design)
  )
  assert.equal(q.lines[0].billed, 2 * Q)
  assert.equal(q.cut, 12500)
  assert.equal(q.lines[0].net + q.lines[1].net, 87501)
  assert.throws(() => quote({ lines: [line(design)], discount: 50001 }, id => db.get('items', id)), /Diskon/)
  assert.throws(() => quantity('0.00001'), /desimal/)
  assert.throws(() => money('-1'), /rupiah/)
  assert.throws(() => day('2026-02-29'), /valid/)
  assert.equal(units(quantity('12.3750')), '12,375')
  for (let n = 1; n <= 80; n++)
    for (let m = 1; m < 30; m++) {
      assert.equal(
        allocate(n, [m, 5, 4, 12]).reduce((a, b) => a + b),
        n
      )
      assert.equal(portion(n, 0, 3, 7) + portion(n, 3, 4, 7), n)
    }
})

test('Harga historis, konversi kemasan, biaya nonperolehan dan draf', t => {
  const { exec, paper, doc, stock, stat, db } = fixture(t)
  const data = {
    lines: [{ ...line(paper, 2, 500), pack: true, factor: 10 }],
    expense: 50,
    account,
    paid: 1050
  }
  const payload = {
    values: { pay: 'full' },
    rows: [{ itemId: paper.id, qty: '2', rate: '500', pack: true, factor: '10' }]
  }
  const { target: draftId } = exec('draft', { type: 'purchase', payload })
  assert.throws(
    () => exec('draft', { type: 'purchase', id: draftId, payload: { values: {}, rows: 'rusak' } }),
    /rincian/
  )
  assert.equal(db.get('drafts', draftId).payload.rows[0].factor, '10')
  assert.equal(stat().prepaid, 0)
  const r = exec('purchase', { ...data, draftId })
  exec('item', { ...itemData(paper), name: 'Nama baru', factor: 25 })
  exec('receipt', { docId: r.docId, full: true })
  assert.equal(doc(r).lines[0].name, paper.name)
  assert.equal(stock(paper).qty, 20 * Q)
  assert.equal(stock(paper).value, 1000)
  assert.equal(stat().expenses, 50)
  assert.equal(db.get('drafts', draftId), undefined)
})

test('Hasil penyimpanan memori dan SQLite sama, termasuk jumlah desimal', t => {
  const a = fixture(t),
    b = fixture(t, { db: new Memory() })
  for (const f of [a, b]) {
    f.buy(f.goods, 3, 1000, { freight: 1, paid: 3001 })
    f.sell(f.goods, 1, 2000)
    f.sell(f.goods, 2, 2000)
    assert.equal(f.stock(f.goods).value, 0)
    assert.equal(f.stat().cogs, 3001)
  }
  assert.deepEqual({ ...a.stat() }, { ...b.stat() })
})

test('Dokumen pengganti tertaut dua arah dan tetap tunggal untuk transaksi keuangan', t => {
  const { exec, doc, stat, db } = fixture(t)
  const old = exec('expense', { account, category: '6102', amount: 540000, reference: 'Desember' })
  exec('reverse', { eventId: old.id, reason: 'Salah angka' })
  const first = exec('expense', { account, category: '6102', amount: 450000, replaces: old.docId })
  assert.equal(doc(first).replacesId, old.docId)
  assert.equal(doc(old).reference, 'Desember')
  assert.equal(db.get('settings', 'replace:' + old.docId).docId, first.docId)
  assert.throws(
    () => exec('expense', { account, category: '6102', amount: 420000, replaces: old.docId }),
    /Pengganti aktif/
  )
  assert.throws(
    () => exec('income', { account, category: '4201', amount: 350000, replaces: old.docId }),
    /tidak sesuai/
  )
  assert.equal(stat().expenses, 450000)
  assert.equal(db.list('docs', { type: 'expense' }).length, 2)
})

test('Pembalikan dan pengganti saldo awal tetap berada pada tanggal awal', t => {
  const { exec, stat, doc, db } = fixture(t, { open: false })
  const original = exec('opening', { cash: [cash] })
  assert.throws(
    () => exec('reverse', { eventId: original.id, reason: 'Nilai awal keliru', date: due }),
    /tanggal pembukaan/
  )
  exec('reverse', { eventId: original.id, reason: 'Nilai awal keliru' })
  assert.equal(stat().cashTotal, 0)
  const next = exec('opening', { cash: [{ ...cash, amount: 750000 }] })
  assert.equal(doc(next).replacesId, original.docId)
  assert.equal(db.get('settings', 'profile').opening, next.docId)
  assert.equal(stat().cashTotal, 750000)
  assert.equal(stat().cashStart, 750000)
  assert.equal(stat().cashChange, 0)
  assert.equal(db.daily(date, date)[0].cash, 0)
  assert.equal(stat().equity, 750000)
})

test('Opname pengganti tetap tertaut setelah draf dimuat ulang', t => {
  const { exec, buy, stock, doc, goods, db } = fixture(t)
  buy(goods, 100, 1000)
  const count = (physical, replaces) => {
    const lines = [{ itemId: goods.id, physical, reason: 'Selisih fisik' }]
    const draftId = exec('countDraft', { lines, replaces }).target
    exec('countDraft', { id: draftId, lines })
    assert.equal(db.get('drafts', draftId).replaces, replaces || '')
    return exec('count', { draftId, lines })
  }
  const first = count(90)
  exec('reverse', { eventId: first.id, reason: 'Salah hitung' })
  const last = count(98, first.docId)
  assert.equal(doc(last).replacesId, first.docId)
  assert.equal(stock(goods).qty, 98 * Q)
  assert.equal(stock(goods).value, 98000)
})

test('Pengiriman boleh diperbarui sebelum dan di sela penerimaan tanpa jurnal atau mutasi stok', t => {
  const { db, buy, goods, exec, doc, stat, stock } = fixture(t)
  const order = buy(goods, 5, 1000, { receive: false, paid: 0, reference: 'Toko-2' })
  const begin = stat()
  const { docId } = order
  const shipment = exec('shipment', { docId, tracking: 'ABC-123' })
  assert.match(shipment.no, /^SHP-/)
  assert.equal(doc(order).stage, 'shipping')
  assert.equal(doc(order).reference, 'Toko-2')
  assert.deepEqual(stat(), begin)
  assert.equal(db.list('ledger', { eventId: shipment.id }).length, 0)
  assert.throws(() => exec('shipment', { docId, tracking: 'ABC-123' }), /belum berubah/)
  exec('receipt', { docId, receipts: [{ index: 0, qty: 2 }], account, paid: 2000 })
  const second = exec('shipment', { docId, tracking: 'XYZ-456', invoice: 'FAKTUR-01' })
  assert.equal(doc(order).stage, 'partial')
  assert.equal(doc(order).tracking, 'XYZ-456')
  assert.equal(stock(goods).qty, 2 * Q)
  assert.equal(stat().purchased, 2000)
  exec('reverse', { eventId: second.id, reason: 'Resi milik pesanan lain' })
  assert.equal(doc(order).tracking, 'ABC-123')
  exec('receipt', { docId, full: true, account, paid: 3000 })
  assert.throws(() => exec('shipment', { docId, invoice: 'Sesudah terima' }), /sudah selesai/)
  assert.equal(stat().purchased, 5000)
})

test('Peringatan biaya mengikuti baris yang rugi meski margin keseluruhan positif', t => {
  const { buy, goods, design, stock, db } = fixture(t)
  buy(goods, 20, 500)
  const items = quote(
    { lines: [line(goods, 1, 1000), { ...line(goods, 1, 600), discount: 200 }, line(design, 1, 25000)] },
    id => db.get('items', id)
  )
  const estimate = simulate(items.lines, id => stock({ id }))
  assert.deepEqual(estimate.belowCost, [1])
  assert.equal(estimate.margin, 25400)
})

test('Koreksi yang disimpan sebagai draf selalu tertaut ke dokumen yang dibalik', t => {
  const { exec, db, sell, design, doc, stat } = fixture(t)
  const sale = sell(design, 1, 50000)
  const payload = { rows: [{ itemId: design.id, qty: '1', rate: '45000' }], values: { date, party: '' } }
  assert.throws(() => exec('draft', { type: 'sale', replaces: sale.docId, payload }), /asal tidak sesuai/)
  exec('reverse', { eventId: sale.id, reason: 'Nominal salah' })
  const { target: draftId } = exec('draft', { type: 'sale', replaces: sale.docId, payload })
  exec('draft', { type: 'sale', id: draftId, payload })
  assert.equal(db.get('drafts', draftId).replaces, sale.docId)
  assert.equal(stat().revenue, 0)
  const data = { draftId, account, paid: 45000, lines: payload.rows }
  assert.throws(() => exec('sale', { ...data, replaces: 'lain' }), /Referensi draf/)
  const replacement = exec('sale', data)
  assert.equal(doc(replacement).replacesId, sale.docId)
  assert.equal(db.get('drafts', draftId), undefined)
  assert.equal(stat().revenue, 45000)
})
