import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdirSync,
  readdirSync,
  renameSync
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Workspace, archive } from '../src/main/archive.mjs'
import { attachmentViews, fileKey, saveFile, resolveFile } from '../src/main/attachments.mjs'
import { submit } from '../src/domain/book.mjs'
import { summary } from '../src/domain/reports.mjs'

const date = '2026-01-01'
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'bku-'))
  const a = new Workspace(join(root, 'A'))
  const b = new Workspace(join(root, 'B'))
  const external = join(root, 'drive')
  mkdirSync(external)
  const run = (w, action, data) => submit(w.db, { id: randomUUID(), action, data: { date, ...data } })
  run(a, 'init', { name: 'Usaha A', start: date, starter: true })
  const design = a.db.list('items', { kind: 'service' })[0]
  const job = run(a, 'order', {
    title: 'Desain',
    account: '1101',
    paid: 20000,
    lines: [{ itemId: design.id, qty: 1 }]
  })
  const source = join(root, 'sketsa.pdf')
  writeFileSync(source, '%PDF-1.7\n%%EOF')
  t.after(() => {
    a.close()
    b.close()
    rmSync(root, { recursive: true, force: true })
  })
  return { root, a, b, run, job, source, external }
}

test('TC-22 · WAL, bukti dan saldo pulih ke instalasi kosong', async t => {
  const { a, b, job, source, external } = setup(t)
  const { id } = saveFile(a.db, a.live, source, { scope: 'proof', target: job.docId })
  const { path } = await archive(a.db, a.live, external)
  const p = await b.preview(path)
  assert.equal(p.company, 'Usaha A')
  assert.equal(p.files, 1)
  assert.equal(b.db.get('settings', 'profile'), undefined)
  const result = await b.restore(p.token)
  assert.equal(result.safety, '')
  assert.deepEqual(summary(a.db, date, date), summary(b.db, date, date))
  const file = resolveFile(b.live, b.db.get('attachments', id))
  assert.deepEqual(readFileSync(file), readFileSync(source))
  assert.ok(file.startsWith(b.live))
  await assert.rejects(b.restore(p.token), /kedaluwarsa/)
})

test('TC-23 · arsip rusak, versi keliru, jalur menyimpang dan cadangan pengaman gagal', async t => {
  const { root, a, b, external, run } = setup(t)
  run(b, 'init', { name: 'Usaha B', start: date })
  const backup = await archive(a.db, a.live, external)
  const file = readFileSync(backup.path)
  const invalid = join(root, 'bad.bku')
  const changed = Buffer.from(file)
  changed[30] ^= 1
  writeFileSync(invalid, changed)
  await assert.rejects(b.preview(invalid))
  const offset = file.length - 36 - file.readUInt32LE(file.length - 36)
  for (const edit of [
    m => (m.schema = 999),
    m => (m.appVersion = '0.99.0'),
    m => (m.created = 'invalid'),
    m => (m.entries[0].key = '../book.sqlite'),
    m => (m.entries[0].size = 100000000000)
  ]) {
    const info = JSON.parse(file.subarray(offset, -36))
    edit(info)
    const json = Buffer.from(JSON.stringify(info))
    const size = Buffer.alloc(4)
    size.writeUInt32LE(json.length)
    writeFileSync(
      invalid,
      Buffer.concat([file.subarray(0, offset), json, size, createHash('sha256').update(json).digest()])
    )
    await assert.rejects(b.preview(invalid))
    assert.equal(b.db.get('settings', 'profile').name, 'Usaha B')
  }
  const ok = await b.preview(backup.path)
  const safety = b.safety
  b.safety = join(root, 'unplugged')
  await assert.rejects(b.restore(ok.token), /terhubung/)
  assert.equal(b.db.get('settings', 'profile').name, 'Usaha B')
  b.safety = safety
  const restored = await b.restore(ok.token)
  assert.ok(existsSync(restored.safety))
  assert.equal(b.db.get('settings', 'profile').name, 'Usaha A')
  assert.equal((await b.preview(restored.safety)).company, 'Usaha B')
})

test('TC-24 · media lepas, retensi per usaha dan keamanan cadangan manual', async t => {
  const { a, external } = setup(t)
  const manual = await archive(a.db, a.live, external, { compressed: false })
  const options = { kind: 'auto', keep: 1 }
  const old = await archive(a.db, a.live, external, options)
  const latest = await archive(a.db, a.live, external, options)
  assert.ok(!existsSync(old.path))
  assert.ok(existsSync(latest.path))
  assert.ok(existsSync(manual.path))
  const before = readdirSync(external)
  await assert.rejects(archive(a.db, a.live, join(external, 'offline'), options), /drive/)
  assert.deepEqual(readdirSync(external), before)
  assert.equal(a.db.list('backups', { ok: false }).length, 1)
  const history = a.db.list('audit', { action: 'backup' })
  assert.deepEqual(
    history.map(h => h.after.ok),
    [true, true, true, false]
  )
  assert.equal(history[0].after.path, manual.path)
  assert.match(history.at(-1).reason, /drive/)
})

test('TC-30 · berkas kerja tersalin, tertaut, dikecualikan dan hilang', async t => {
  const { a, b, job, source, external } = setup(t)
  const options = { scope: 'job', target: job.docId }
  const copy = saveFile(a.db, a.live, source, options)
  const link = saveFile(a.db, a.live, source, { ...options, linked: true })
  const excluded = await archive(a.db, a.live, external)
  assert.equal(excluded.omitted.length, 2)
  let p = await b.preview(excluded.path)
  await b.restore(p.token)
  assert.ok(attachmentViews(b.db, b.live, job.docId).every(f => f.missing))
  const full = await archive(a.db, a.live, external, { jobs: true })
  rmSync(source)
  p = await b.preview(full.path)
  await b.restore(p.token)
  for (const file of [copy, link]) {
    const item = b.db.get('attachments', file.id)
    assert.ok(!item.linked && !item.link)
    assert.ok(existsSync(resolveFile(b.live, item)))
  }
  const missing = await archive(a.db, a.live, external, { jobs: true })
  assert.equal(missing.omitted.length, 1)
  assert.equal(missing.omitted[0].status, 'missing')
  assert.throws(() => fileKey({ id: '../unsafe', scope: 'job', ext: 'zip' }))
})

test('Interupsi saat promosi direktori mengembalikan data aktif sebelumnya', t => {
  const root = mkdtempSync(join(tmpdir(), 'bku-recovery-'))
  const w = new Workspace(root)
  submit(w.db, { id: randomUUID(), action: 'init', data: { name: 'Pulih', start: date } })
  w.close()
  renameSync(w.live, w.prev)
  mkdirSync(w.live)
  const after = new Workspace(root)
  t.after(() => {
    after.close()
    rmSync(root, { recursive: true, force: true })
  })
  assert.equal(after.db.get('settings', 'profile').name, 'Pulih')
})
