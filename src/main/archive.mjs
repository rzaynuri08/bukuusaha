import { createHash, randomUUID } from 'node:crypto'
import { join, dirname, basename } from 'node:path'
import {
  createReadStream,
  createWriteStream,
  readSync,
  openSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  renameSync,
  rmSync,
  appendFileSync,
  fsyncSync,
  unlinkSync
} from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform, PassThrough } from 'node:stream'
import { createGzip, createGunzip } from 'node:zlib'
import { check, today } from '../domain/numbers.mjs'
import { uuidPattern } from '../domain/book.mjs'
import { reconcile } from '../domain/reports.mjs'
import { Storage, inspectDatabase, SCHEMA } from './storage.mjs'
import { fileKey, resolveFile, verifyFile, checkPath, limits } from './attachments.mjs'

const MAGIC = Buffer.from('BKU-DESKTOP-1\n')
const DB_KEY = 'database/book.sqlite'
const MAX_MANIFEST = 16 * 1024 ** 2
const MAX_UNPACKED = 16 * 1024 ** 3
const hash = data => createHash('sha256').update(data).digest()
const validSize = n => Number.isSafeInteger(n) && n > 0 && n <= MAX_UNPACKED
export const bookFile = live => join(live, DB_KEY)

function header(file) {
  checkPath(file)
  const stat = lstatSync(file)
  const size = stat.size
  check(
    stat.isFile() && !stat.isSymbolicLink() && size > MAGIC.length + 36 && size < MAX_UNPACKED * 2,
    'Ukuran arsip tidak valid.'
  )
  const fd = openSync(file, 'r')
  function read(n, at) {
    const b = Buffer.alloc(n)
    check(readSync(fd, b, 0, n, at) === n, 'Arsip terpotong.')
    return b
  }
  try {
    check(MAGIC.equals(read(MAGIC.length, 0)), 'Format cadangan tidak dikenali.')
    const footer = read(36, size - 36)
    const length = footer.readUInt32LE(0)
    check(
      length > 0 && length <= MAX_MANIFEST && length + 36 + MAGIC.length < size,
      'Indeks arsip tidak valid.'
    )
    const data = read(length, size - 36 - length)
    check(hash(data).equals(footer.subarray(4)), 'Checksum manifest tidak cocok.')
    const m = JSON.parse(data.toString('utf8'))
    check(
      m.format === 1 &&
        m.schema === SCHEMA &&
        typeof m.appVersion === 'string' &&
        /^0\.1\.\d+$/.test(m.appVersion),
      'Versi cadangan tidak didukung.'
    )
    check(
      Array.isArray(m.entries) &&
        m.entries.length > 0 &&
        m.entries.length <= 100001 &&
        Array.isArray(m.omitted) &&
        typeof m.company === 'string' &&
        typeof m.created === 'string' &&
        typeof m.uid === 'string' &&
        uuidPattern.test(m.uid) &&
        Number.isFinite(Date.parse(m.created)) &&
        ['manual', 'auto', 'safety'].includes(m.kind) &&
        typeof m.compressed === 'boolean',
      'Manifest tidak lengkap.'
    )
    let p = MAGIC.length,
      total = 0
    const keys = new Set()
    for (const [i, e] of m.entries.entries()) {
      check(
        validSize(e.size) &&
          validSize(e.length) &&
          e.start === p &&
          typeof e.checksum === 'string' &&
          /^[a-f0-9]{64}$/.test(e.checksum),
        'Entri cadangan rusak.'
      )
      if (i === 0) check(e.key === DB_KEY && e.size <= 4 * 1024 ** 3, 'Database cadangan tidak valid.')
      else {
        check(
          e.key === fileKey(e) && e.size <= limits[e.scope] * 1024 ** 2,
          'Jalur atau ukuran lampiran tidak valid.'
        )
      }
      check(!keys.has(e.key), 'Entri cadangan ganda.')
      keys.add(e.key)
      p += e.length
      total += e.size
      check(total <= MAX_UNPACKED, 'Data cadangan melampaui batas ekstraksi.')
    }
    check(p === size - 36 - length, 'Panjang isi arsip tidak sesuai.')
    check(
      m.omitted.length <= 100000 &&
        new Set(m.omitted.map(o => o.id)).size === m.omitted.length &&
        m.omitted.every(
          o =>
            typeof o.id === 'string' &&
            uuidPattern.test(o.id) &&
            typeof o.name === 'string' &&
            ['excluded', 'missing'].includes(o.status)
        ),
      'Daftar lampiran tidak valid.'
    )
    return m
  } finally {
    closeSync(fd)
  }
}

function measure(max) {
  let size = 0
  const h = createHash('sha256')
  const meter = new Transform({
    transform(chunk, enc, cb) {
      size += chunk.length
      if (size > max) return cb(new Error('Ukuran hasil ekstraksi melampaui manifest.'))
      h.update(chunk)
      cb(null, chunk)
    }
  })
  return { meter, end: () => ({ size, checksum: h.digest('hex') }) }
}

async function addEntry(file, target, manifest, details) {
  const start = lstatSync(target).size
  const { meter, end } = measure(lstatSync(file).size)
  await pipeline(
    createReadStream(file),
    meter,
    manifest.compressed ? createGzip({ level: 6 }) : new PassThrough(),
    createWriteStream(target, { flags: 'a', mode: 0o600 })
  )
  manifest.entries.push({ ...details, start, length: lstatSync(target).size - start, ...end() })
}

export async function unpack(file, parent) {
  const manifest = header(file)
  const stage = mkdtempSync(join(parent, 'restore-'))
  try {
    for (const e of manifest.entries) {
      // Paths have to equal the canonical UUID key, not just start with a folder.
      const target = join(stage, e.key)
      mkdirSync(dirname(target), { recursive: true })
      const { meter, end } = measure(e.size)
      await pipeline(
        createReadStream(file, { start: e.start, end: e.start + e.length - 1 }),
        manifest.compressed ? createGunzip() : new PassThrough(),
        meter,
        createWriteStream(target, { flags: 'wx', mode: 0o600 })
      )
      const result = end()
      check(
        result.size === e.size && result.checksum === e.checksum,
        'Checksum tidak cocok untuk ' + e.key + '.'
      )
      if (e.key !== DB_KEY) verifyFile(target, e)
    }
    const profile = inspectDatabase(bookFile(stage))
    check(
      profile.uid === manifest.uid && profile.name === manifest.company,
      'Profil usaha berbeda dari manifest.'
    )
    const db = new Storage(bookFile(stage))
    try {
      const found = new Map(manifest.entries.slice(1).map(e => [e.key, e]))
      const missing = new Set(manifest.omitted.map(o => o.id))
      db.transaction(() => {
        for (const item of db.list('attachments')) {
          const entry = found.get(fileKey(item))
          if (!entry) {
            check(item.scope === 'job' && missing.delete(item.id), 'Lampiran wajib tidak disertakan.')
          } else {
            check(
              entry.id === item.id && entry.scope === item.scope && entry.name === item.name,
              'Informasi lampiran berbeda dari manifest.'
            )
            found.delete(entry.key)
          }
          // Never trust an absolute link from another computer.
          db.put('attachments', { ...item, link: '', linked: !entry, size: entry?.size || item.size })
        }
        check(!found.size && !missing.size, 'Lampiran tidak terdaftar di database.')
      })
      db.verify()
      check(reconcile(db).ok, 'Cadangan tidak lolos rekonsiliasi.')
    } finally {
      db.close()
    }
    return { stage, manifest }
  } catch (e) {
    rmSync(stage, { recursive: true, force: true })
    throw e
  }
}

function backupLog(db, kind, ok, path, message = '') {
  const log = { id: randomUUID(), at: new Date().toISOString(), date: today(), kind, ok, path, message }
  db.transaction(() => {
    db.put('backups', log)
    if (kind !== 'restore')
      db.put('audit', {
        id: log.id,
        at: log.at,
        date: log.date,
        action: 'backup',
        target: 'backup',
        after: { kind, ok, path },
        reason: ok ? '' : message
      })
  })
  return log
}

function localStamp(d) {
  return (
    today(d) +
    '_' +
    [d.getHours(), d.getMinutes(), d.getSeconds()].map(v => String(v).padStart(2, '0')).join('-')
  )
}

export async function archive(db, live, folder, options = {}) {
  const kind = options.kind || 'manual'
  const company = db.get('settings', 'profile')
  check(company, 'Pembukuan belum ada.')
  const auto = kind === 'auto'
  const suffix = auto ? '_auto' : kind === 'safety' ? '_pengaman' : ''
  const stamp = new Date()
  const output = join(
    folder,
    'BukuUsaha_' + localStamp(stamp) + suffix + '_' + randomUUID().slice(0, 8) + '.bku'
  )
  const partial = output + '.partial'
  const parent = dirname(live)
  let work,
    checked,
    committed = false
  try {
    checkPath(folder)
    check(
      existsSync(folder) && lstatSync(folder).isDirectory(),
      'Folder cadangan tidak terhubung. Periksa drive yang dipilih.'
    )
    work = mkdtempSync(join(parent, 'backup-'))
    const src = join(work, 'book.sqlite')
    await db.snapshot(src)
    const manifest = {
      format: 1,
      schema: SCHEMA,
      appVersion: options.version || '0.1.0',
      uid: company.uid,
      company: company.name,
      created: stamp.toISOString(),
      kind,
      compressed: options.compressed !== false,
      entries: [],
      omitted: []
    }
    writeFileSync(partial, MAGIC, { flag: 'wx', mode: 0o600 })
    await addEntry(src, partial, manifest, { key: DB_KEY })
    const snapshot = new Storage(src)
    let attachments
    try {
      attachments = snapshot.list('attachments')
    } finally {
      snapshot.close()
    }
    for (const item of attachments) {
      const source = resolveFile(live, item)
      if (item.scope === 'job' && (!options.jobs || !source || !existsSync(source))) {
        manifest.omitted.push({
          id: item.id,
          name: item.name,
          status: source && existsSync(source) ? 'excluded' : 'missing'
        })
        continue
      }
      check(source && existsSync(source), 'Lampiran tidak ditemukan. ' + item.name)
      verifyFile(source, item)
      await addEntry(source, partial, manifest, {
        key: fileKey(item),
        id: item.id,
        scope: item.scope,
        ext: item.ext,
        name: item.name,
        linked: item.linked
      })
    }
    const data = Buffer.from(JSON.stringify(manifest))
    check(data.length <= MAX_MANIFEST, 'Manifest terlalu besar.')
    const size = Buffer.alloc(4)
    size.writeUInt32LE(data.length)
    appendFileSync(partial, Buffer.concat([data, size, hash(data)]))
    const fd = openSync(partial, 'r+')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    checked = await unpack(partial, work)
    check(!existsSync(output), 'Nama cadangan tidak tersedia.')
    renameSync(partial, output)
    committed = true
    const log = backupLog(db, kind, true, output)
    if (auto) {
      const keep = Math.max(1, Math.min(365, Number(options.keep) || 30))
      const old = db
        .list('backups', { kind: 'auto', ok: true }, { reverse: true })
        .filter(
          f =>
            dirname(f.path) === folder &&
            /^BukuUsaha_[\d-]+_[\d-]+_auto_[a-f0-9]{8}\.bku$/.test(basename(f.path))
        )
        .filter(f => existsSync(f.path))
      for (const f of old.slice(keep)) {
        try {
          const prior = header(f.path)
          if (prior.kind === 'auto' && prior.uid === company.uid) unlinkSync(f.path)
        } catch {
          /* Keep unreadable or unrelated files. */
        }
      }
    }
    return { ...log, omitted: checked.manifest.omitted }
  } catch (e) {
    try {
      backupLog(db, kind, false, folder, e.message)
    } catch {
      /* Original error is more useful. */
    }
    if (!committed) {
      try {
        rmSync(partial, { force: true })
      } catch {}
    }
    throw e
  } finally {
    if (work) rmSync(work, { recursive: true, force: true })
  }
}

// Atomic directory promotion avoids mixing the old WAL or attachments with
// the restored database. A previous folder survives a power interruption.
export class Workspace {
  constructor(root) {
    this.root = root
    this.live = join(root, 'active')
    this.prev = join(root, 'previous')
    this.safety = join(root, 'safety')
    this.defaults = join(root, 'backups')
    for (const path of [root, this.safety, this.defaults]) mkdirSync(path, { recursive: true })
    if (existsSync(this.prev)) {
      if (existsSync(this.live)) renameSync(this.live, join(root, 'interrupted-' + randomUUID()))
      renameSync(this.prev, this.live)
    }
    this.db = new Storage(bookFile(this.live))
    this.pending = null
  }

  async preview(file) {
    this.cancel()
    const data = await unpack(file, this.root)
    this.pending = { ...data, token: randomUUID() }
    const { company, created, schema, appVersion, entries, omitted } = data.manifest
    return {
      company,
      created,
      schema,
      appVersion,
      files: entries.length - 1,
      omitted,
      token: this.pending.token
    }
  }

  cancel() {
    if (this.pending) rmSync(this.pending.stage, { recursive: true, force: true })
    this.pending = null
  }

  async restore(token) {
    check(this.pending?.token === token && token, 'Pratinjau kedaluwarsa. Pilih ulang cadangan.')
    const { stage, manifest } = this.pending
    let saved
    if (this.db.get('settings', 'profile')) {
      saved = await archive(this.db, this.live, this.safety, { kind: 'safety', jobs: true })
    }
    inspectDatabase(bookFile(stage))
    this.db.close()
    let moved = false,
      installed = false
    try {
      renameSync(this.live, this.prev)
      moved = true
      renameSync(stage, this.live)
      installed = true
      this.db = new Storage(bookFile(this.live))
      this.db.verify()
      check(reconcile(this.db).ok, 'Rekonsiliasi setelah pemulihan gagal.')
      backupLog(this.db, 'restore', true, saved?.path || '', 'Cadangan ' + manifest.created)
      this.db.put('audit', {
        id: randomUUID(),
        at: new Date().toISOString(),
        date: today(),
        action: 'restore',
        target: 'profile',
        after: manifest.created
      })
      // Move the rollback folder aside before cleanup, so a cleanup failure is
      // never confused with an interrupted promotion on the next launch.
      const retired = join(this.root, 'retired-' + randomUUID())
      renameSync(this.prev, retired)
      this.pending = null
      try {
        rmSync(retired, { recursive: true, force: true })
      } catch {}
      return { company: manifest.company, safety: saved?.path || '', omitted: manifest.omitted }
    } catch (e) {
      if (installed) {
        try {
          this.db.close()
        } catch {}
        renameSync(this.live, stage)
      }
      if (moved) renameSync(this.prev, this.live)
      this.db = new Storage(bookFile(this.live))
      throw e
    }
  }

  close() {
    this.cancel()
    this.db.close()
  }
}
