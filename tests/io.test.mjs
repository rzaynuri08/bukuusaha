import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { fixture, date, due, account, party } from './fixture.mjs'
import { catalogTable, previewWorkbook, workbookBuffer } from '../src/main/spreadsheet.mjs'
import { invoiceHtml, csv, reportHtml } from '../src/main/output.mjs'
import { Service, writeAtomic } from '../src/main/service.mjs'
import { report } from '../src/domain/reports.mjs'

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'bku-io-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))
  return dir
}

test('TC-31 · keluaran CSV, XLSX dan faktur memakai filter, pelolosan teks, dan tidak mengubah saldo', async t => {
  const { db, exec, sell, design, banner, stat, bill } = fixture(t)
  exec('profile', { name: 'Cetak <Uji> & Rekan' })
  const r = sell(design, 1, 100000, { paid: 10000, party: '=2+2', due, note: '<script>contoh</script>' })
  sell(banner, 1, 40000, { lines: [{ itemId: banner.id, qty: 1, length: 100, width: 100, rate: 40000 }] })
  const before = stat()
  const logCount = db.list('ledger').length
  const filtered = report(db, {
    type: 'sales',
    from: date,
    until: due,
    itemId: design.id,
    status: 'Sebagian'
  })
  assert.equal(filtered.rows.length, 1)
  const file = csv(filtered)
  assert.ok(file.includes('"\'=2+2"'))
  assert.ok(file.includes('100000'))
  assert.ok(!file.includes('Banner'))
  const html = reportHtml(db.get('settings', 'profile'), filtered)
  assert.match(html, /Cetak &lt;Uji&gt; &amp; Rekan/)
  assert.doesNotMatch(html, /Banner/)
  const xlsx = await workbookBuffer(filtered)
  const copy = new ExcelJS.Workbook()
  await copy.xlsx.load(xlsx)
  assert.equal(copy.worksheets[0].rowCount, 2)
  assert.equal(copy.worksheets[0].getRow(2).getCell(3).value, '=2+2')
  assert.equal(copy.worksheets[0].getRow(2).getCell(10).value, 100000)
  for (const width of [0, 58, 80]) {
    const invoice = invoiceHtml(db, r.docId, '', null, width)
    if (width) {
      assert.doesNotMatch(invoice, /<table>/)
      assert.match(invoice, /Jatuh tempo/)
      assert.match(invoice, /Cetak &lt;Uji&gt; &amp; Rekan/)
    }
    assert.match(invoice, /Rp90\.000/)
    assert.match(invoice, /&lt;script&gt;contoh&lt;\/script&gt;/)
    assert.doesNotMatch(invoice, /<script>/)
  }
  assert.match(invoiceHtml(db, r.docId, '', bill(r).id), /Jatuh tempo/)
  assert.deepEqual(stat(), before)
  assert.equal(db.list('ledger').length, logCount)
})

test('Katalog Excel lengkap dapat dipindahkan, termasuk bahan di baris akhir dan komposisi', async t => {
  const dir = temp(t)
  const src = fixture(t)
  const dst = fixture(t, { starter: false })
  const path = join(dir, 'katalog.xlsx')
  const catalog = src.db.list('items').reverse()
  const sheet = catalogTable(catalog)
  writeAtomic(path, await workbookBuffer(sheet))
  const preview = await previewWorkbook(dst.db, path)
  assert.equal(preview.length, 8)
  assert.deepEqual(
    preview.filter(p => p.error),
    []
  )
  assert.equal(dst.db.list('items').length, 0)
  dst.exec('importItems', { items: preview.map(p => p.data) })
  const loaded = dst.db.list('items')
  assert.deepEqual(catalogTable(loaded).rows.sort(), sheet.rows.sort())
  const dup = await previewWorkbook(dst.db, path)
  assert.ok(dup.every(p => /duplikat/.test(p.error)))
  const justPrint = catalogTable([src.color], catalog)
  assert.equal(JSON.parse(justPrint.rows[0].at(-1))[0].code, 'BHN-01')
})

test('Pratinjau impor menolak formula, duplikasi, harga negatif dan komposisi tanpa sumber', async t => {
  const path = join(temp(t), 'data.xlsx')
  const { db, exec } = fixture(t, { starter: false })
  const table = catalogTable([])
  table.rows = [
    ['DS-1', 'Jasa', 'Jasa desain', 'file', 'Per satuan'],
    ['ds-1', 'Duplikat', 'service', 'file', 'unit'],
    ['DS-2', { formula: '1+1' }, 'service', 'file', 'unit'],
    ['DS-3', 'Negatif', 'service', 'file', 'unit', '', '', -1000],
    ['P-04', 'Bahan hilang', 'print', 'file', 'unit', ...Array(13).fill(''), '[{"code":"XX","qty":"1"}]']
  ]
  writeFileSync(path, await workbookBuffer(table))
  const preview = await previewWorkbook(db, path)
  assert.deepEqual(
    preview.map(r => !!r.error),
    [false, true, true, true, true]
  )
  assert.match(preview[1].error, /duplikat/)
  assert.match(preview[2].error, /formula/)
  assert.match(preview[4].error, /komposisi/)
  const a = preview[0].data
  assert.throws(() => exec('importItems', { items: [a, a] }), /dipakai/)
  assert.equal(db.list('items').length, 0)
  writeFileSync(path, 'bukan Excel')
  await assert.rejects(previewWorkbook(db, path))
})

test('Layanan desktop menyimpan data lintas sesi, membatasi permintaan dan mencadangkan saat jadwal terlewat', async t => {
  const home = mkdtempSync(join(tmpdir(), 'bku-svc-'))
  const drive = join(home, 'drive')
  let svc = new Service(home)
  t.after(() => {
    svc.work.close()
    rmSync(home, { recursive: true, force: true })
  })
  assert.equal(svc.read('start').profile, null)
  assert.throws(() => svc.read('docs'), /pembukuan/)
  const run = (action, data) => svc.execute({ action, id: randomUUID(), data })
  run('init', { name: party, start: date, starter: true })
  assert.throws(() => svc.read('sql'), /diizinkan/)
  assert.throws(() => svc.read('docs', { type: 'asal' }), /tidak sesuai/)
  assert.throws(() => svc.setDestination(svc.work.live), /di luar/)
  mkdirSync(drive)
  svc.setDestination(drive)
  const first = await svc.automatic()
  assert.ok(existsSync(first.path))
  assert.equal(await svc.automatic(), undefined)
  assert.equal(await svc.automatic(true), undefined)
  const item = svc.read('start').items.find(i => i.code === 'DS-01')
  const r = run('sale', { date, account, paid: item.rate, lines: [{ itemId: item.id, qty: 1 }] })
  assert.equal(svc.read('detail', { id: r.docId }).ledger.length, 2)
  assert.equal(svc.read('docs', { query: 'DS-01' }).list[0].id, r.docId)
  assert.equal(svc.read('cash', { from: date, until: due }).rows[0].debit, 50000)
  svc.setPreferences({ ...svc.preferences, keep: 1, onClose: true })
  const manual = await svc.backup()
  const last = await svc.automatic(true)
  assert.ok(!existsSync(first.path))
  assert.ok(existsSync(manual.path))
  assert.equal(readdirSync(drive).length, 2)
  svc.work.close()
  svc = new Service(home)
  assert.equal(svc.read('start').profile.name, party)
  assert.equal(svc.folder, drive)
  assert.equal(svc.read('start').lastBackup.path, last.path)
  assert.equal(svc.read('check').ok, true)
  assert.equal(svc.read('report', { type: 'sales', from: date, until: due }).rows.length, 1)
  assert.match(readFileSync(svc.location, 'utf8'), /drive/)
})

test('Faktur pemesan merahasiakan biaya dan pembayaran vendor, termasuk utang yang dilunasi', t => {
  const { exec, db, vendor } = fixture(t)
  const job = exec('order', {
    lines: [{ itemId: vendor.id, qty: 1, rate: 250000 }],
    paid: 80000,
    account,
    party,
    note: 'Catatan produksi internal'
  })
  const cost = exec('cost', {
    docId: job.docId,
    index: 0,
    costType: 'Maklon',
    party: 'Partner cetak',
    amount: 170000,
    account,
    paid: 120000,
    due
  })
  const ap = db.list('bills', { docId: job.docId })[0]
  const payment = exec('pay', { billId: ap.id, amount: 50000, account })
  const deliver = exec('deliver', { docId: job.docId, paid: 170000, account })
  for (const width of [0, 58, 80]) {
    const print = invoiceHtml(db, job.docId, '', null, width)
    assert.ok(print.includes(job.no) && print.includes(deliver.no))
    assert.ok(!print.includes(cost.no) && !print.includes(payment.no))
    assert.doesNotMatch(print, /120\.000|Rp50\.000|Partner cetak|Catatan produksi internal/)
    assert.match(print, /Rp250\.000/)
  }
  const proof = invoiceHtml(db, job.docId, '', ap.id)
  assert.ok(proof.includes(payment.no))
  assert.match(proof, /Partner cetak/)
})

test('Salinan otomatis baru segera dibuat bila lokasi tujuan pindah', async t => {
  const home = mkdtempSync(join(tmpdir(), 'bku-svc-'))
  const drive = join(home, 'drive')
  const svc = new Service(home)
  t.after(() => {
    svc.work.close()
    rmSync(home, { recursive: true, force: true })
  })
  svc.execute({ action: 'init', id: randomUUID(), data: { name: party, start: date } })
  const first = await svc.automatic()
  mkdirSync(drive)
  svc.setDestination(drive)
  const next = await svc.automatic()
  assert.ok(next.path.startsWith(drive))
  assert.ok(existsSync(first.path) && existsSync(next.path))
  assert.equal(await svc.automatic(), undefined)
})

test('Tagihan manual tidak dapat memakai nomor dokumen kredit atau nomor tagihan aktif', t => {
  const { exec, sell, bill, design, stat } = fixture(t)
  const r = sell(design, 1, 50000, { paid: 0, party, due })
  for (const reference of [r.no.toLowerCase(), bill(r).no]) {
    assert.throws(
      () => exec('manualBill', { type: 'ar', counter: '4201', party, due, reference, amount: 50000 }),
      /sudah terdaftar/
    )
  }
  assert.equal(stat().ar, 50000)
})

test('Pencarian menemukan nomor penerimaan, jurnal, tagihan, resi, dan nama tanpa menggabungkan identitas', t => {
  const { db, exec, buy, goods, bill } = fixture(t)
  const one = buy(goods, 4, 15000, {
    paid: 0,
    receive: false,
    store: 'Toko marketplace',
    tracking: 'resi-0908',
    invoice: 'faktur-MIX',
    party
  })
  const two = buy(goods, 2, 23000, { paid: 0, party, due })
  const rec = exec('receipt', { docId: one.docId, receipts: [{ index: 0, qty: 4 }], due, party })
  for (const query of [rec.no, rec.journalNo, bill(one).no, 'marketplace', '0908', 'faktur-mix']) {
    assert.deepEqual(
      db.documents({ query }).map(d => d.id),
      [one.docId]
    )
  }
  assert.equal(db.documents({ query: party }).length, 2)
  assert.equal(db.documents({ query: 'itemId' }).length, 0)
  assert.notEqual(bill(one).id, bill(two).id)
  assert.equal(db.documents({ query: "' or 1=1 --" }).length, 0)
})
