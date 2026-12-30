// This script is executed with the Electron binary from the build itself.
import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'

const root = pathToFileURL(resolve(process.argv[2]) + '/')
const { Service } = await import(new URL('src/main/service.mjs', root))
const { workbookBuffer } = await import(new URL('src/main/spreadsheet.mjs', root))
const home = mkdtempSync(join(tmpdir(), 'buku-package-'))
let a, b
try {
  a = new Service(join(home, 'original'))
  const date = '2026-01-01'
  const run = (action, data) => a.execute({ id: randomUUID(), action, data: { date, ...data } })
  run('init', { start: date, name: 'Uji paket', starter: true })
  const items = a.read('start').items
  const itemId = code => items.find(p => p.code === code).id
  run('opening', { stocks: [{ itemId: itemId('BHN-01'), qty: 500, value: 75000 }] })
  run('sale', { lines: [{ itemId: itemId('PR-02'), qty: 10 }], account: '1101', paid: 20000 })
  const result = a.read('report', { type: 'profit', from: date, until: date })
  assert.equal(result.rows.at(-1)[1], 18500)
  const file = await workbookBuffer(result)
  assert.equal(file.subarray(0, 2).toString(), 'PK')
  const saved = await a.backup()
  b = new Service(join(home, 'other'))
  const preview = await b.work.preview(saved.path)
  await b.work.restore(preview.token)
  assert.deepEqual(b.read('report', { type: 'profit', from: date, until: date }), result)
  assert.ok(b.read('check').ok)
  console.log(
    'Mesin Electron ' +
      process.versions.electron +
      ' di dalam paket berhasil mencatat penjualan, membuat XLSX, dan memulihkan cadangan.'
  )
} finally {
  a?.work.close()
  b?.work.close()
  rmSync(home, { recursive: true, force: true, maxRetries: 5 })
}
