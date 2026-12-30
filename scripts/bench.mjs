import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir, platform, release, cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import { Service } from '../src/main/service.mjs'
import { summary } from '../src/domain/reports.mjs'

const root = mkdtempSync(join(tmpdir(), 'bukuusaha-bench-'))
const count = Number(process.argv[2] || 100000)
const nItems = 10000
const samples = Number(process.argv[3] || 20)
if (!Number.isInteger(samples) || samples < 1 || samples > 100 || !Number.isInteger(count) || count <= 0)
  throw Error('Jumlah pengujian tidak valid.')
let service
const result = {
  os: platform() + ' ' + release(),
  cpu: cpus()[0].model,
  ramGiB: Math.round(totalmem() / 1024 ** 3),
  version: process.versions.node,
  products: nItems,
  transactions: count,
  note: 'Waktu proses utama Node.js + SQLite. Waktu tampilan Electron diukur terpisah.',
  ms: {},
  samples,
  warm: {}
}
function time(label, fn) {
  const start = performance.now()
  const value = fn()
  result.ms[label] = Math.round((performance.now() - start) * 10) / 10
  return value
}

function sample(label, fn) {
  const readings = []
  for (let i = 0; i < samples; i++) {
    const start = performance.now()
    fn(i)
    readings.push(Math.round((performance.now() - start) * 10) / 10)
  }
  readings.sort((a, b) => a - b)
  result.warm[label] = {
    median: readings[Math.ceil(samples / 2) - 1],
    p95: readings[Math.ceil(samples * 0.95) - 1],
    max: readings.at(-1)
  }
}
try {
  service = new Service(root)
  function run(action, data) {
    return service.execute({ id: randomUUID(), action, data })
  }
  run('init', { name: 'Tolok ukur sementara', start: '2025-01-01' })
  run('opening', { cash: [{ account: '1101', amount: 10000000 }] })
  const items = Array.from({ length: nItems }, (_, i) => ({
    code: 'ITM-' + String(i + 1).padStart(5, '0'),
    name: 'Cetak dokumen ' + (i + 1),
    kind: i % 3 ? 'service' : 'material',
    category: i % 3 ? 'Jasa' : 'Bahan',
    unit: i % 3 ? 'file' : 'lembar',
    rate: 1000 + i,
    cost: 500
  }))
  const seed = performance.now()
  run('importItems', { items })
  const batch = service.db.list('items', { kind: 'service' })
  // Only the disposable seed phase uses NORMAL. Real measured writes below
  // are made after reopening with the application's full durability settings.
  service.db.handle.exec('PRAGMA synchronous=NORMAL')
  const sale = (i, date) =>
    run('sale', {
      date,
      account: '1101',
      paid: batch[i % batch.length].rate,
      lines: [{ itemId: batch[i % batch.length].id, qty: 1 }]
    })
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(2025, 0, 1 + Math.floor((i * 365) / count))).toISOString().slice(0, 10)
    sale(i, d)
    if ((i + 1) % 25000 === 0) console.error(i + 1 + ' transaksi siap')
  }
  result.seedSeconds = Math.round((performance.now() - seed) / 1000)
  result.databaseMiB = Math.round(statSync(service.db.file).size / 1024 ** 2)
  service.work.close()
  const period = { from: '2025-12-01', until: '2025-12-31' }
  const state = time('startup', () => {
    service = new Service(root)
    return service.read('start')
  })
  time('catalogSearch', () =>
    state.items.filter(i => (i.name + ' ' + i.code + ' ' + i.barcode).toLowerCase().includes('dokumen 92'))
  )
  time('dashboard', () => service.read('dashboard', period))
  time('listPage', () => service.read('docs', { type: 'sale', limit: 50 }))
  time('save', () => sale(123, '2025-12-31'))
  time('monthlyProfit', () => service.read('report', { type: 'profit', ...period }))
  const sales = time('monthlySales', () => service.read('report', { type: 'sales', ...period }))
  result.monthlyLines = sales.rows.length
  const checks = time('reconciliation', () => service.read('check', { until: period.until }))
  const totals = summary(service.db, period.from, period.until)
  const net = sales.columns.indexOf('Bersih')
  if (
    !checks.ok ||
    totals.revenue !== sales.rows.reduce((n, r) => n + r[net], 0) ||
    totals.profit !== totals.revenue ||
    totals.assets !== totals.equity + totals.liabilities
  )
    throw Error('Rekonsiliasi gagal')
  sample('catalogSearch', i =>
    state.items.filter(it =>
      (it.name + ' ' + it.code + ' ' + it.barcode).toLowerCase().includes('dokumen ' + i)
    )
  )
  sample('dashboard', () => service.read('dashboard', period))
  sample('listPage', i => service.read('docs', { type: 'sale', limit: 50, offset: i * 50 }))
  sample('monthlyProfit', () => service.read('report', { type: 'profit', ...period }))
  sample('monthlySales', () => service.read('report', { type: 'sales', ...period }))
  sample('save', i => sale(400 + i, '2025-12-31'))
  sample('refresh', () => service.read('start'))
  if (!service.read('check', { until: period.until }).ok)
    throw Error('Rekonsiliasi setelah pengujian berulang gagal')
  console.log(JSON.stringify(result, null, 2))
} finally {
  if (service?.db.handle.isOpen) service.work.close()
  rmSync(root, { recursive: true, force: true })
}
