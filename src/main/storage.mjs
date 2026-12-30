import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { check, safe } from '../domain/numbers.mjs'

export const SCHEMA = 1
// Each record keeps its immutable, versioned document payload plus indexed
// columns for the operational queries. No user input supplies SQL identifiers.
const tables = {
  settings: [],
  sequences: [],
  accounts: [],
  categories: [],
  items: ['code', 'barcode', 'kind', 'active'],
  docs: ['date', 'no', 'type', 'stage', 'lastDate'],
  events: ['date', 'no', 'kind', 'docId', 'journalNo'],
  ledger: ['date', 'no', 'docId', 'eventId', 'account', 'debit', 'credit', 'cash', 'kind'],
  moves: ['date', 'no', 'docId', 'eventId', 'itemId', 'qty', 'value', 'delta', 'amount'],
  bills: ['docId', 'type', 'date', 'due', 'account', 'no', 'left', 'purpose'],
  billHistory: ['date', 'docId', 'eventId', 'billId'],
  drafts: ['type'],
  audit: ['date', 'action', 'target'],
  attachments: ['target', 'scope'],
  backups: ['date', 'kind', 'ok']
}
const relations = {
  docId: 'docs',
  eventId: 'events',
  account: 'accounts',
  itemId: 'items',
  billId: 'bills'
}
const integers = new Set([
  'debit',
  'credit',
  'cash',
  'delta',
  'qty',
  'value',
  'amount',
  'active',
  'left',
  'ok'
])
const quote = s => '"' + s + '"'
const schema =
  Object.entries(tables)
    .map(([table, fields]) => {
      const columns = [
        'id TEXT NOT NULL PRIMARY KEY',
        "data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$.id')=id)"
      ]
      for (const f of fields) {
        let column =
          quote(f) +
          (integers.has(f) ? ' INTEGER' : ' TEXT') +
          " GENERATED ALWAYS AS (json_extract(data,'$." +
          f +
          "')) STORED NOT NULL"
        if (Object.hasOwn(relations, f)) column += ' REFERENCES ' + relations[f] + '(id)'
        columns.push(column)
      }
      return 'CREATE TABLE ' + quote(table) + '(' + columns.join(',') + ') STRICT;'
    })
    .join('\n') +
  String.raw`
CREATE UNIQUE INDEX item_code ON items(code COLLATE NOCASE);
CREATE UNIQUE INDEX item_barcode ON items(barcode) WHERE barcode <> '';
CREATE UNIQUE INDEX document_number ON docs(no);
CREATE UNIQUE INDEX event_number ON events(no);
CREATE UNIQUE INDEX journal_number ON events(journalNo) WHERE journalNo <> '';
CREATE UNIQUE INDEX bill_number ON bills(no);
CREATE INDEX doc_kind ON docs(type, date);
CREATE INDEX doc_stage ON docs(stage, date);
CREATE INDEX doc_date ON docs(date);
CREATE INDEX events_parent ON events(docId, date);
CREATE INDEX events_date ON events(date, kind);
CREATE INDEX events_aggregate ON events(date,
  json_extract(data,'$.effects.purchased'),json_extract(data,'$.effects.waste'));
CREATE INDEX ledger_parent ON ledger(docId);
CREATE INDEX ledger_event ON ledger(eventId);
CREATE INDEX ledger_totals ON ledger(date, account, debit, credit);
CREATE INDEX ledger_account ON ledger(account, date);
CREATE INDEX ledger_cash ON ledger(cash, date, kind);
CREATE INDEX moves_item ON moves(itemId);
CREATE INDEX moves_parent ON moves(docId);
CREATE INDEX moves_event ON moves(eventId);
CREATE INDEX moves_period ON moves(itemId, date);
CREATE INDEX bills_parent ON bills(docId);
CREATE INDEX bills_left ON bills("left", due);
CREATE INDEX bill_activity ON billHistory(billId, date);
CREATE INDEX files_target ON attachments(target);
CREATE INDEX audit_target ON audit(target);
CREATE INDEX audit_date ON audit(date);
PRAGMA user_version=1;
`

function configure(db) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
}

function verify(db) {
  check(db.prepare('PRAGMA user_version').get().user_version === SCHEMA, 'Versi basis data tidak didukung.')
  check(
    db.prepare('PRAGMA integrity_check(1)').get().integrity_check === 'ok',
    'Pemeriksaan integritas SQLite gagal.'
  )
  check(!db.prepare('PRAGMA foreign_key_check').get(), 'Ada relasi data yang terputus.')
}

function definitions(db) {
  return db
    .prepare(
      "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name"
    )
    .all()
}

export function inspectDatabase(file) {
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  const expected = new DatabaseSync(':memory:')
  try {
    configure(db)
    db.exec('PRAGMA query_only=ON')
    expected.exec(schema)
    check(
      JSON.stringify(definitions(db)) === JSON.stringify(definitions(expected)),
      'Struktur database cadangan tidak sesuai.'
    )
    verify(db)
    const company = db.prepare("SELECT data FROM settings WHERE id='profile'").get()
    check(company, 'Profil usaha tidak ditemukan pada cadangan.')
    return JSON.parse(company.data)
  } finally {
    db.close()
    expected.close()
  }
}

export class Storage {
  cache = new Map()
  constructor(file = ':memory:') {
    this.file = file
    const fresh = file === ':memory:' || !existsSync(file)
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.handle = new DatabaseSync(file, { allowExtension: false })
    try {
      configure(this.handle)
      if (fresh) this.transaction(() => this.handle.exec(schema))
      const version = this.handle.prepare('PRAGMA user_version').get().user_version
      check(version === SCHEMA, 'Versi database ' + version + ' belum didukung. Data tidak diubah.')
      this.handle.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
      const quick = this.handle.prepare('PRAGMA quick_check(1)').get()
      check(quick.quick_check === 'ok', 'Database gagal diperiksa. Pilih cadangan yang valid.')
    } catch (error) {
      this.handle.close()
      throw error
    }
  }

  stmt(sql) {
    if (!this.cache.has(sql)) this.cache.set(sql, this.handle.prepare(sql))
    return this.cache.get(sql)
  }

  transaction(fn) {
    this.handle.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      check(!(result instanceof Promise), 'Transaksi harus selesai sebelum konfirmasi.')
      this.handle.exec('COMMIT')
      return result
    } catch (e) {
      if (this.handle.isTransaction) this.handle.exec('ROLLBACK')
      throw e
    }
  }

  verify() {
    verify(this.handle)
  }
  async snapshot(target) {
    await backup(this.handle, target, { rate: 512 })
  }
  close() {
    this.cache.clear()
    this.handle.close()
  }

  get(name, id) {
    check(Object.hasOwn(tables, name), 'Tabel tidak terdaftar.')
    if (typeof id !== 'string' || !id) return undefined
    const row = this.stmt('SELECT data FROM ' + quote(name) + ' WHERE id=?').get(id)
    return row && JSON.parse(row.data)
  }

  put(name, row) {
    check(Object.hasOwn(tables, name) && typeof row.id === 'string' && row.id, 'Data tidak lengkap.')
    const immutable = ['moves', 'billHistory', 'ledger', 'audit', 'backups'].includes(name)
    const sql =
      'INSERT INTO ' +
      quote(name) +
      '(id,data) VALUES (?,?)' +
      (immutable ? '' : ' ON CONFLICT(id) DO UPDATE SET data=excluded.data')
    this.stmt(sql).run(row.id, JSON.stringify(row))
  }

  drop(name, id) {
    check(name === 'drafts', 'Penghapusan hanya untuk draf.')
    this.stmt('DELETE FROM drafts WHERE id=?').run(id)
  }

  list(name, filter = {}, { from, until, reverse = false, limit, offset = 0 } = {}) {
    check(Object.hasOwn(tables, name), 'Tabel tidak terdaftar.')
    const conditions = [],
      values = []
    for (const [key, value] of Object.entries(filter)) {
      check(tables[name].includes(key) || key === 'id', 'Filter tidak dikenali.')
      conditions.push(quote(key) + '=?')
      values.push(typeof value === 'boolean' ? Number(value) : value)
    }
    if (from) {
      conditions.push('date>=?')
      values.push(from)
    }
    if (until) {
      conditions.push('date<=?')
      values.push(until)
    }
    const sql =
      'SELECT data FROM ' +
      quote(name) +
      (conditions.length ? ' WHERE ' + conditions.join(' AND ') : '') +
      ' ORDER BY rowid ' +
      (reverse ? 'DESC' : 'ASC') +
      (limit != null ? ' LIMIT ? OFFSET ?' : '')
    if (limit != null) values.push(limit, offset)
    return this.stmt(sql)
      .all(...values)
      .map(row => JSON.parse(row.data))
  }

  next(id) {
    const n = safe((this.get('sequences', id)?.n || 0) + 1)
    this.put('sequences', { id, n })
    return n
  }

  totals(from, until) {
    const results = this.stmt(
      'SELECT account, SUM(debit-credit) AS balance FROM ledger WHERE date BETWEEN ? AND ? GROUP BY account'
    ).all(from, until)
    return Object.fromEntries(results.map(row => [row.account, safe(row.balance)]))
  }

  // Independent checks for damaged or inconsistent data. Individual journal
  // discrepancies and broken stock chains can cancel out in an overall sum.
  controls(until) {
    const cash = this.stmt(
      'SELECT coalesce(sum(debit-credit),0) AS value FROM ledger WHERE cash=1 AND date<=?'
    ).get(until).value
    const entries = this.stmt(
      `SELECT count(*) AS n FROM (
      SELECT e.id, e.data, sum(l.debit) AS dr, sum(l.credit) AS cr,
        max(l.date<>e.date OR l.docId<>e.docId OR l.no<>e.no OR l.debit<0 OR l.credit<0
          OR (l.debit>0)=(l.credit>0) OR l.cash<>(coalesce(json_extract(a.data,'$.cash'),'')<>'')
          OR json_extract(l.data,'$.journalNo')<>e.journalNo) AS invalid
      FROM events e LEFT JOIN ledger l ON l.eventId=e.id LEFT JOIN accounts a ON a.id=l.account
      WHERE e.date<=? GROUP BY e.rowid
      HAVING invalid OR coalesce(dr,0)<>coalesce(cr,0) OR coalesce(dr,0)<>json_extract(e.data,'$.debit')
    )`
    ).get(until).n
    const stock = this.stmt(
      `SELECT count(*) AS n FROM (
      SELECT qty,value,delta,amount,date,json_extract(data,'$.start') AS start,
        json_extract(data,'$.beforeValue') AS beforeValue,
        lag(qty,1,0) OVER item AS priorQty,lag(value,1,0) OVER item AS priorValue,lag(date) OVER item AS priorDate
      FROM moves WHERE date<=? WINDOW item AS (PARTITION BY itemId ORDER BY rowid)
    ) WHERE qty<0 OR value<0 OR (qty=0 AND value<>0) OR start<>priorQty OR beforeValue<>priorValue
      OR priorQty+delta<>qty OR priorValue+amount<>value OR priorDate>date`
    ).get(until).n
    const bills = this.stmt(
      `SELECT count(*) AS n FROM bills b
      LEFT JOIN billHistory h ON h.rowid=(SELECT max(rowid) FROM billHistory WHERE billId=b.id)
      WHERE b.date<=? AND (h.id IS NULL OR json_extract(h.data,'$.state')<>json(b.data)
        OR b."left"<0 OR b."left"<>json_extract(b.data,'$.amount')+json_extract(b.data,'$.adjusted')-json_extract(b.data,'$.paid'))`
    ).get(until).n
    return { cash, entries, stock, bills }
  }

  operating(from, until) {
    return this.stmt(
      "SELECT coalesce(sum(json_extract(data,'$.effects.purchased')),0) AS purchased, coalesce(sum(json_extract(data,'$.effects.waste')),0) AS waste FROM events WHERE date BETWEEN ? AND ?"
    ).get(from, until)
  }

  daily(from, until) {
    return this.stmt(
      `SELECT date,
      sum(CASE WHEN account LIKE '41%' THEN credit-debit ELSE 0 END) AS sales,
      sum(CASE WHEN substr(account,1,1) IN ('4','5','6') THEN credit-debit ELSE 0 END) AS profit,
      sum(CASE WHEN cash=1 AND kind<>'opening' AND
        (kind<>'reverse' OR json_extract(data,'$.reverses') IS NOT 'opening') THEN debit-credit ELSE 0 END) AS cash
      FROM ledger WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date`
    ).all(from, until)
  }

  // Only pull full document snapshots for the active slice of the list.
  documents({ type, stage, filter, open = false, query, from, until, offset = 0, limit = 100 }) {
    const cond = [],
      args = []
    if (type) {
      const types = Array.isArray(type) ? type : [type]
      cond.push('type IN (' + types.map(() => '?').join(',') + ')')
      args.push(...types)
    }
    if (stage) {
      cond.push('stage=?')
      args.push(stage)
    }
    if (filter === 'active')
      cond.push("stage IN ('processing','design','approval','revision','approved','print','finishing')")
    if (filter === 'unpaid')
      cond.push(
        "stage NOT IN ('reversed','cancelled') AND json_extract(data,'$.paid') - coalesce(json_extract(data,'$.refundTotal'),0) < json_extract(data,'$.total') - coalesce(json_extract(data,'$.cancelled'),0) - json_extract(data,'$.returns')"
      )
    if (filter === 'pending') cond.push("stage IN ('ordered','shipping','partial')")
    if (open) cond.push("stage NOT IN ('reversed','cancelled','delivered','received','closed')")
    if (from) {
      cond.push('date>=?')
      args.push(from)
    }
    if (until) {
      cond.push('date<=?')
      args.push(until)
    }
    if (query) {
      cond.push(`(
        instr(lower(concat_ws(' ',docs.no,json_extract(docs.data,'$.party'),json_extract(docs.data,'$.phone'),
          json_extract(docs.data,'$.reference'),json_extract(docs.data,'$.title'),json_extract(docs.data,'$.invoice'),
          json_extract(docs.data,'$.store'),json_extract(docs.data,'$.tracking'))),lower(?))>0
        OR EXISTS(SELECT 1 FROM json_each(docs.data,'$.lines') l
          WHERE instr(lower(concat_ws(' ',json_extract(l.value,'$.name'),json_extract(l.value,'$.code'))),lower(?))>0)
        OR docs.id IN (SELECT e.docId FROM events e WHERE instr(lower(e.no),lower(?))>0 OR instr(lower(e.journalNo),lower(?))>0)
        OR docs.id IN (SELECT b.docId FROM bills b WHERE instr(lower(concat_ws(' ',b.no,json_extract(b.data,'$.party'),
          json_extract(b.data,'$.phone'))),lower(?))>0)
      )`)
      args.push(query, query, query, query, query)
    }
    const sql =
      'SELECT data FROM docs' +
      (cond.length ? ' WHERE ' + cond.join(' AND ') : '') +
      ' ORDER BY date DESC,rowid DESC LIMIT ? OFFSET ?'
    return this.stmt(sql)
      .all(...args, limit, offset)
      .map(r => JSON.parse(r.data))
  }

  latest(table, until) {
    const key = { moves: 'itemId', billHistory: 'billId', events: 'docId' }[table]
    check(typeof key === 'string', 'Rekap tidak tersedia.')
    const sql =
      'SELECT data FROM ' +
      table +
      ' WHERE rowid IN (SELECT max(rowid) FROM ' +
      table +
      ' WHERE date<=? GROUP BY ' +
      key +
      ') ORDER BY rowid DESC'
    return this.stmt(sql)
      .all(until)
      .map(row => JSON.parse(row.data))
  }

  orderSnapshots(until, type = 'order') {
    const sql =
      'SELECT data FROM events WHERE rowid IN (SELECT max(e.rowid) FROM docs d JOIN events e ON d.id=e.docId WHERE d.type=? AND e.date<=? GROUP BY e.docId)'
    return this.stmt(sql)
      .all(type, until)
      .map(row => JSON.parse(row.data).after)
      .filter(d => d.stage !== 'reversed')
  }
}
