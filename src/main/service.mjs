import {
  existsSync,
  renameSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  lstatSync
} from 'node:fs'
import { join, relative, isAbsolute, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { submit } from '../domain/book.mjs'
import { check, str, day, today, choice, money } from '../domain/numbers.mjs'
import { labels, stageNames } from '../domain/accounts.mjs'
import { billsAt, report, range, dashboard, stockAt, reconcile, summary } from '../domain/reports.mjs'
import { attachmentViews, checkPath, jobEstimate } from './attachments.mjs'
import { archive, Workspace } from './archive.mjs'

export function writeAtomic(path, bytes) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600, flush: true })
    renameSync(temp, path)
  } catch (e) {
    try {
      rmSync(temp, { force: true })
    } catch {}
    throw e
  }
}

function permittedFolder(folder, live) {
  const diff = relative(realpathSync(live), realpathSync(folder))
  check(
    diff && (diff === '..' || diff.startsWith('../') || diff.startsWith('..\\') || isAbsolute(diff)),
    'Pilih folder di luar data aktif.'
  )
}

function page(input) {
  const limit = Math.max(1, Math.min(500, money(input.limit || 100)))
  const offset = money(input.offset)
  return { limit, offset }
}

const defaultSettings = { automatic: true, onClose: false, compressed: true, jobs: false, keep: 30 }

export class Service {
  constructor(home, version = '0.1.0') {
    this.work = new Workspace(join(home, 'books'))
    this.config = join(home, 'config')
    mkdirSync(this.config, { recursive: true })
    this.location = join(this.config, 'destination.json')
    this.version = version
  }
  get db() {
    return this.work.db
  }
  get profile() {
    return this.db.get('settings', 'profile')
  }
  get folder() {
    if (!existsSync(this.location)) return this.work.defaults
    return checkPath(JSON.parse(readFileSync(this.location, 'utf8')).folder)
  }
  get preferences() {
    const p = this.db.get('settings', 'backup') || defaultSettings
    return {
      automatic: p.automatic === true,
      onClose: p.onClose === true,
      compressed: p.compressed !== false,
      jobs: p.jobs === true,
      keep: Math.min(365, Math.max(1, Number(p.keep) || 30))
    }
  }
  setDestination(folder) {
    checkPath(folder)
    check(lstatSync(folder).isDirectory(), 'Pilih folder lokal.')
    permittedFolder(folder, this.work.live)
    const before = this.folder
    writeAtomic(this.location, JSON.stringify({ folder }))
    this.db.put('audit', {
      id: randomUUID(),
      at: new Date().toISOString(),
      date: today(),
      action: 'destination',
      target: 'backup',
      before,
      after: folder
    })
    return folder
  }
  setPreferences(data) {
    const keep = money(data.keep, 'keep', true)
    check(keep <= 365, 'Retensi maksimum 365 cadangan.')
    const before = this.preferences
    const after = {
      id: 'backup',
      automatic: data.automatic === true,
      onClose: data.onClose === true,
      compressed: data.compressed === true,
      jobs: data.jobs === true,
      keep
    }
    this.db.transaction(() => {
      this.db.put('settings', after)
      this.db.put('audit', {
        id: randomUUID(),
        at: new Date().toISOString(),
        date: today(),
        action: 'preferences',
        target: 'backup',
        before,
        after
      })
    })
    return this.preferences
  }
  async backup(kind = 'manual', folder = this.folder, jobs = this.preferences.jobs) {
    if (existsSync(folder)) permittedFolder(folder, this.work.live)
    return archive(this.db, this.work.live, folder, {
      ...this.preferences,
      jobs: jobs === true,
      kind,
      version: this.version
    })
  }
  automatic(close = false) {
    if (!this.profile) return Promise.resolve()
    const p = this.preferences
    if (close ? !p.onClose : !p.automatic) return Promise.resolve()
    const last = this.db.list('backups', { kind: 'auto', ok: true }, { reverse: true, limit: 1 })[0]
    if (!close && last?.date === today() && dirname(last.path) === this.folder && existsSync(last.path))
      return Promise.resolve()
    return this.backup('auto')
  }
  execute(command) {
    return submit(this.db, command)
  }
  read(key, input = {}) {
    const db = this.db,
      profile = this.profile
    if (key === 'start') {
      if (!profile) return { profile: null, version: this.version }
      const cash = db.totals('1900-01-01', today())
      const last = db.list('backups', {}, { reverse: true, limit: 1 })[0]
      const recent = db
        .list('backups', { ok: true }, { reverse: true, limit: 8 })
        .find(b => b.kind !== 'restore')
      return {
        profile,
        version: this.version,
        items: db.list('items'),
        stocks: stockAt(db, today()),
        accounts: db.list('accounts').map(a => ({ ...a, balance: cash[a.id] || 0 })),
        categories: db.list('categories'),
        drafts: db.list('drafts', {}, { reverse: true }),
        logo: attachmentViews(db, this.work.live, 'profile')[0]?.thumbnail || '',
        lastBackup: recent || null,
        backupError: last?.ok === false ? last.message : ''
      }
    }
    check(profile, 'Buat atau pulihkan pembukuan dahulu.')
    switch (key) {
      case 'dashboard':
        return dashboard(db, input.from, input.until)
      case 'docs': {
        const types = input.type == null ? [] : Array.isArray(input.type) ? input.type : [input.type]
        check(types.length <= 25 && types.every(k => Object.hasOwn(labels, k)), 'Jenis dokumen tidak sesuai.')
        const { limit, offset } = page(input)
        const list = db.documents({
          type: types.length ? types : undefined,
          stage: input.stage ? choice(input.stage, Object.keys(stageNames)) : '',
          filter: input.filter,
          open: input.open === true,
          from: input.from ? day(input.from) : '',
          until: input.until ? day(input.until) : '',
          query: str(input.query, 'Pencarian', false, 140),
          limit: limit + 1,
          offset
        })
        return { list: list.slice(0, limit), more: list.length > limit }
      }
      case 'detail': {
        const docId = str(input.id, 'Dokumen', true, 80)
        const doc = db.get('docs', docId)
        check(doc, 'Dokumen tidak ditemukan.')
        return {
          doc,
          events: db.list('events', { docId }).map(({ before, after, bills, ...event }) => event),
          ledger: db.list('ledger', { docId }),
          moves: db.list('moves', { docId }),
          bills: db.list('bills', { docId }).filter(b => !b.void),
          replacement: db.get('settings', 'replace:' + docId)?.docId || '',
          files: attachmentViews(db, this.work.live, docId)
        }
      }
      case 'attachments':
        return attachmentViews(db, this.work.live, str(input.target, 'Tujuan', true, 80))
      case 'bills':
        return billsAt(db, day(input.until || today()))
      case 'report':
        return report(db, input)
      case 'check':
        return reconcile(db, day(input.until || today()))
      case 'cash': {
        const period = range(input.from, input.until)
        const filter = { cash: true }
        if (input.account) filter.account = str(input.account, 'Akun', true, 30)
        return {
          balances: summary(db, input.from, input.until).cash,
          rows: db.list('ledger', filter, { ...period, ...page(input), reverse: true })
        }
      }
      case 'backup':
        return {
          folder: this.folder,
          path: this.work.live,
          prefs: this.preferences,
          estimate: jobEstimate(db, this.work.live),
          logs: db.list('backups', {}, { reverse: true, limit: 40 })
        }
      case 'audit': {
        const filter = input.target ? { target: str(input.target, 'Referensi', true, 80) } : {}
        return db
          .list('audit', filter, { ...page(input), reverse: true })
          .map(row => (row.action === 'importItems' ? { ...row, after: row.after.length + ' item' } : row))
      }
      case 'auditDetail': {
        const event = db.get('events', input.id)
        return event ? { before: event.before, after: event.after, details: event.details } : null
      }
      default:
        check(false, 'Operasi baca tidak diizinkan.')
    }
  }
}
