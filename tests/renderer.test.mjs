import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { buildSync } from 'esbuild'
import { createElement as element } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Service } from '../src/main/service.mjs'
import { today } from '../src/domain/numbers.mjs'
import { reportTitles } from '../src/domain/reports.mjs'

// Exercise the actual React components against a disposable SQLite database.
// Layout, keyboard navigation and the Electron preload have separate E2E tests.
async function components() {
  const folder = resolve('.local')
  mkdirSync(folder, { recursive: true })
  const bundle = join(folder, 'ssr-' + randomUUID() + '.mjs')
  try {
    buildSync({
      stdin: {
        contents: "export * from './src/ui/App'; export {Context} from './src/ui/hooks'",
        resolveDir: process.cwd()
      },
      outfile: bundle,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      bundle: true,
      jsx: 'automatic',
      loader: { '.svg': 'dataurl' }
    })
    return await import(pathToFileURL(bundle).href)
  } finally {
    rmSync(bundle, { force: true })
  }
}

const { Panel, Content, Navigation, Welcome, Context } = await components()

function ui(t) {
  const home = mkdtempSync(join(tmpdir(), 'buku-ui-'))
  const service = new Service(home)
  t.after(() => {
    service.work.close()
    rmSync(home, { recursive: true, force: true })
  })
  const date = today()
  const submit = (action, data) => service.execute({ id: randomUUID(), action, data: { date, ...data } })
  const render = (view, props = {}, params = {}) => {
    const value = {
      page: props.page || 'home',
      params,
      state: service.read('start'),
      initialQuery: (k, p) => service.read(k, p)
    }
    return renderToStaticMarkup(element(Context.Provider, { value }, element(view, props)))
  }
  const page = (name, params) => render(Content, { page: name }, params)
  const modal = overlay => render(Panel, { overlay })
  const setup = () => {
    submit('init', { start: date, name: 'Studio aman <cetak>', starter: true })
    const [paper, ink, black, color, banner, design, goods, vendor] = service.read('start').items
    const account = '1101'
    submit('opening', {
      cash: [{ account, amount: 5000000 }],
      stocks: [{ itemId: paper.id, qty: 500, value: 75000 }]
    })
    const sale = submit('sale', {
      account,
      paid: 10000,
      party: 'Rina',
      due: date,
      lines: [{ itemId: color.id, qty: 10 }]
    })
    const order = submit('order', {
      title: 'Undangan',
      account,
      party: 'Aris',
      paid: 15000,
      lines: [{ itemId: design.id, qty: 1 }]
    })
    const purchase = submit('purchase', { lines: [{ itemId: paper.id, qty: 200, rate: 150 }] })
    return { sale, order, purchase, paper, ink, black, color, banner, design, goods, vendor, account }
  }
  return { date, setup, submit, render, page, modal, service }
}

test('React · beranda tanpa data, navigasi, semua menu dan laporan terisi dari SQLite', t => {
  const { setup, render, page, modal, submit, service } = ui(t)
  const welcome = render(Welcome)
  assert.match(welcome, /Selamat datang/)
  assert.match(welcome, /Pulihkan cadangan/)
  assert.match(welcome, /data:image\/svg/)
  const { sale, order, purchase, paper } = setup()
  const rail = render(Navigation, { compact: true })
  assert.doesNotMatch(rail, /Master pelanggan|Master supplier|<cetak>/)
  assert.match(rail, /Studio aman &lt;cetak&gt;/)
  for (const key of [
    'home',
    'sales',
    'jobs',
    'buy',
    'production',
    'catalog',
    'inventory',
    'cash',
    'bills',
    'reports',
    'prefs'
  ]) {
    const html = page(key)
    assert.match(html, /<h1>/, key)
    assert.doesNotMatch(html, /NaN|undefined|role="alert"/, key)
  }
  for (const tab of ['accounts', 'period', 'backup', 'audit']) assert.match(page('prefs', { tab }), /<h2>/)
  for (const [type, title] of Object.entries(reportTitles)) {
    const html = page('reports', { type })
    assert.ok(html.includes(title), type)
    assert.match(html, /<table>/, type)
  }
  assert.match(page('home'), /Rp18\.500/)
  assert.match(page('bills'), /Rina/)
  assert.match(page('inventory'), /490 lembar/)
  assert.match(page('production'), /Undangan/)
  for (const r of [sale, order, purchase]) {
    const detail = modal({ kind: 'detail', id: r.docId })
    assert.ok(detail.includes(r.no))
    assert.ok(detail.includes('Jurnal'))
  }
  const d = service.read('detail', { id: order.docId }).doc
  for (const action of [
    'deliver',
    'stage',
    'cancelOrder',
    'revision',
    'vendor',
    'cost',
    'advance',
    'waste'
  ]) {
    assert.match(modal({ kind: 'action', doc: d, action }), /<dialog/)
  }
  const p = service.read('detail', { id: purchase.docId }).doc
  assert.match(modal({ kind: 'action', doc: p, action: 'receipt' }), /30\.000/)
  assert.match(modal({ kind: 'action', doc: p, action: 'shipment' }), /Nomor resi/)
  assert.match(modal({ kind: 'detail', id: p.id }), /Perbarui kiriman/)
  const count = submit('countDraft', { lines: [{ itemId: paper.id }] })
  assert.match(modal({ kind: 'count', id: count.target }), /Fisik HVS A4/)
  for (const kind of ['item', 'finance', 'account', 'import', 'restore', 'opening', 'find'])
    assert.match(modal({ kind }), /<dialog/)
})

test('React · harga, tagihan kondisional, draf dan 20 baris kasir', t => {
  const { setup, modal, submit, page } = ui(t)
  const { account, design, color } = setup()
  const row = (i, item = design) => ({
    key: 'r' + i,
    itemId: item.id,
    qty: '1',
    rate: String(item.rate),
    note: '',
    extra: '',
    discount: '',
    discountMode: 'amount'
  })
  const rows = Array.from({ length: 20 }, (_, n) => row(n))
  const data = { rows, values: { pay: 'full' } }
  const cash = modal({ kind: 'editor', mode: 'sale', data })
  assert.match(cash, /Rp1\.000\.000/)
  assert.equal((cash.match(/data-row=/g) || []).length, 20)
  assert.doesNotMatch(cash, /Nama pihak|pelanggan|Jatuh tempo|Telepon/)
  const credit = modal({
    kind: 'editor',
    mode: 'sale',
    data: { rows: [row(1)], values: { pay: 'part' }, payments: [{ account, amount: '10000' }] }
  })
  assert.match(credit, /Rp40\.000/)
  assert.match(credit, /Nama pihak yang berutang/)
  assert.match(credit, /Jatuh tempo/)
  const invalid = modal({ kind: 'editor', mode: 'sale', data: { rows: [{ ...row(1), qty: '0' }] } })
  assert.match(invalid, /aria-invalid="true"/)
  assert.match(invalid, /Jumlah atau ukuran harus lebih dari nol/)
  const draft = submit('draft', { type: 'sale', payload: { rows: [row(2, color)], values: { pay: 'full' } } })
  assert.match(page('sales'), /Draf tersimpan/)
  const print = modal({ kind: 'editor', mode: 'sale', id: draft.target })
  assert.match(print, /Melanjutkan draf/)
  assert.match(print, /Simulasi margin/)
  assert.match(print, /Rp1\.550/)
  assert.match(modal({ kind: 'item', id: color.id }), /Kebutuhan/)
  assert.match(modal({ kind: 'editor', mode: 'purchase' }), /Penjual, marketplace/)
  assert.match(modal({ kind: 'editor', mode: 'order' }), /Nama pemesan/)
})
