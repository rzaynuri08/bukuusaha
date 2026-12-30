import { check, money, quantity, day, str, safe, rows, share, sum, Q, units } from './numbers.mjs'
import { stockAccount, labels, billAccount, prefixes, incoming } from './accounts.mjs'

export function numberFor(db, prefix, date) {
  const seed = prefix + '-' + date.slice(0, 7).replace('-', '')
  return seed + '-' + String(db.next(seed)).padStart(4, '0')
}

export function assertPeriod(profile, date) {
  check(day(date) >= profile.start, 'Tanggal mendahului awal pembukuan.', 'date')
  check(!profile.lock || date > profile.lock, 'Periode sampai ' + profile.lock + ' sudah dikunci.', 'date')
}

export function balance(db, itemId) {
  const last = db.list('moves', { itemId }, { reverse: true, limit: 1 })[0]
  return { qty: last?.qty || 0, value: last?.value || 0, last }
}

export function deadline(date, due, opening = false) {
  const value = day(due, 'Jatuh tempo')
  check(opening || value >= date, 'Jatuh tempo mendahului tanggal tagihan.', 'due')
  return value
}

export function identity(input, mandatory = false) {
  return {
    party: str(input.party, 'Nama pihak', mandatory, 150),
    phone: str(input.phone, 'Telepon', false, 50)
  }
}

export function newDocument(t, type) {
  return {
    id: t.uuid(),
    type,
    date: t.date,
    no: t.no,
    stage: 'confirmed',
    lastDate: t.date,
    note: t.note,
    party: '',
    phone: '',
    total: 0,
    paid: 0,
    advance: 0,
    wip: 0,
    returns: 0,
    lines: [],
    parts: [],
    vendors: [],
    costs: [],
    revisions: [],
    extraSales: 0
  }
}

// All writes run in the caller's transaction. Each event has a single parent
// document. Child events capture before/after state for as-of reports and undo.
export class Posting {
  constructor(db, cmd, profile, uuid, at) {
    this.db = db
    this.uuid = uuid
    this.profile = profile
    this.at = at
    this.id = cmd.id
    this.kind = cmd.action
    this.input = cmd.data
    this.date = cmd.action === 'opening' ? profile.start : day(cmd.data.date)
    assertPeriod(profile, this.date)
    this.no = numberFor(db, prefixes[this.kind], this.date)
    this.note = str(cmd.data.note, 'Catatan', false, 2000)
    this.reason = str(cmd.data.reason, 'Alasan')
    this.reference = str(cmd.data.reference, 'Referensi', false, 120)
    this.journal = []
    this.moves = []
    this.bills = new Map()
    this.before = null
    this.effects = {}
    this.details = {}
  }

  create(type = this.kind) {
    this.doc = newDocument(this, type)
    return this.doc
  }

  load(id = this.input.docId, types) {
    const doc = this.db.get('docs', id)
    check(doc && (!types || types.includes(doc.type)), 'Dokumen asal tidak ditemukan.')
    check(doc.stage !== 'reversed', 'Dokumen ' + doc.no + ' sudah dibalik.')
    check(
      doc.lastDate <= this.date,
      'Tanggal harus pada atau setelah ' + doc.lastDate + ' untuk ' + doc.no + '.',
      'date'
    )
    if (this.input.version != null)
      check(doc.version === this.input.version, 'Dokumen berubah. Muat ulang sebelum melanjutkan.')
    this.before = JSON.parse(JSON.stringify(doc))
    this.doc = doc
    return doc
  }

  item(id) {
    const item = this.db.get('items', id)
    check(item, 'Item tidak ditemukan. Periksa katalog.')
    return item
  }

  post(account, value, memo = '') {
    if (safe(value) === 0) return
    const acc = this.db.get('accounts', account)
    check(acc, 'Akun tidak ditemukan.')
    this.journal.push({
      account,
      debit: Math.max(0, value),
      credit: Math.max(0, -value),
      memo,
      cash: !!acc.cash
    })
  }

  cash(id, signed, memo) {
    const acc = this.db.get('accounts', id)
    check(acc?.cash && acc.active, 'Pilih akun kas, bank, atau dompet digital aktif.', 'account')
    this.post(acc.id, signed, memo)
  }

  payments(input, max, direction = 1, changeAllowed = false) {
    const list =
      input.payments != null ? rows(input.payments, 0, 30) : [{ account: input.account, amount: input.paid }]
    const parts = list
      .map(x => ({ account: x.account, amount: money(x.amount, 'paid') }))
      .filter(x => x.amount)
    const tender = sum(parts, p => p.amount)
    const change = Math.max(0, tender - max)
    if (change) {
      check(
        changeAllowed && parts.length === 1 && this.db.get('accounts', parts[0].account)?.cash === 'cash',
        'Pembayaran melebihi sisa. Kembalian hanya untuk satu akun tunai.',
        'paid'
      )
      parts[0].amount -= change
    }
    for (const p of parts) this.cash(p.account, direction * p.amount, this.reference)
    this.details.payments = parts
    this.details.tender = tender
    this.details.change = change
    return tender - change
  }

  move(itemId, delta, fixedValue, reason, line = null) {
    const item = this.item(itemId)
    const account = stockAccount[item.kind]
    check(account && Number.isSafeInteger(delta) && delta, 'Pilih item stok dan jumlah yang valid.')
    const last = this.moves.findLast(m => m.itemId === itemId) || balance(this.db, itemId).last
    check(
      !last || last.date <= this.date,
      'Tanggal mundur ditolak. ' +
        item.name +
        ' sudah dimutasi pada ' +
        last?.date +
        ' oleh ' +
        last?.no +
        '.',
      'date'
    )
    const start = last?.qty || 0
    const beforeValue = last?.value || 0
    const qty = safe(start + delta)
    check(
      qty >= 0,
      'Stok ' +
        item.name +
        ' tidak cukup. Tersedia ' +
        units(start) +
        ' ' +
        item.unit +
        ', dibutuhkan ' +
        units(-delta) +
        ' ' +
        item.unit +
        '.',
      'qty'
    )
    const amount =
      fixedValue != null ? safe(fixedValue) : qty === 0 ? -beforeValue : share(beforeValue, delta, start)
    const value = safe(beforeValue + amount)
    check(
      value >= 0 && (qty || !value) && (delta > 0 ? amount >= 0 : amount <= 0),
      'Nilai stok tidak dapat direkonsiliasi. Periksa mutasi sebelumnya.'
    )
    const row = {
      id: this.uuid(),
      itemId,
      date: this.date,
      no: this.no,
      reason,
      start,
      beforeValue,
      delta,
      amount,
      qty,
      value,
      line,
      unit: item.unit,
      account,
      name: item.name,
      code: item.code,
      category: item.category,
      eventId: this.id,
      docId: this.doc.id
    }
    this.moves.push(row)
    this.post(account, amount, item.name)
    return row
  }

  readBill(id) {
    if (this.bills.has(id)) return this.bills.get(id).after
    const found = this.db.get('bills', id)
    check(found && found.docId === this.doc.id && !found.void, 'Tagihan tidak ditemukan.')
    this.bills.set(id, { before: { ...found }, after: found })
    return found
  }

  openBill(type, amount, input, purpose = 'main', account = billAccount[type]) {
    check(amount > 0 && account === billAccount[type], 'Periksa jenis dan nilai tagihan.')
    const d = this.doc
    const bill = {
      id: this.uuid(),
      no: numberFor(this.db, incoming(type) ? 'PIU' : 'UTG', this.date),
      docId: d.id,
      origin: d.no,
      purpose,
      type,
      account,
      date: this.date,
      due: deadline(this.date, input.due, this.kind === 'opening'),
      ...identity(input, true),
      amount,
      adjusted: 0,
      paid: 0,
      left: amount,
      note: str(input.note, 'Catatan', false, 2000),
      void: false
    }
    this.bills.set(bill.id, { before: null, after: bill })
    this.post(account, incoming(type) ? amount : -amount, bill.party)
    return bill
  }

  reduceBills(types, total, purpose = 'main') {
    const open = this.db
      .list('bills', { docId: this.doc.id })
      .filter(b => !b.void && types.includes(b.type) && b.purpose === purpose && b.left > 0)
    let left = total
    for (const row of open) {
      if (!left) break
      const b = this.readBill(row.id)
      const amount = Math.min(left, b.left)
      b.adjusted -= amount
      b.left -= amount
      this.post(b.account, incoming(b.type) ? -amount : amount, b.party)
      left -= amount
    }
    return left
  }

  effect(key, value) {
    this.effects[key] = safe((this.effects[key] || 0) + value)
  }

  finish() {
    const { db, doc, kind, date, at, id, no, note, reason, reference, effects, details } = this
    const debit = sum(this.journal, x => x.debit)
    check(debit === sum(this.journal, x => x.credit), 'Jurnal tidak seimbang. Transaksi dibatalkan.')
    const journalNo = debit ? numberFor(db, 'JRN', date) : ''
    doc.version = (this.before?.version || 0) + 1
    doc.lastDate = date
    doc.lastEvent = id
    db.put('docs', doc)
    const ev = {
      id,
      kind,
      date,
      at,
      no,
      docId: doc.id,
      docNo: doc.no,
      journalNo,
      debit,
      note,
      reason,
      reference,
      effects,
      details,
      before: this.before,
      after: doc,
      bills: [...this.bills.values()],
      voids: this.voids || '',
      reversedBy: ''
    }
    db.put('events', ev)
    for (const row of this.journal)
      db.put('ledger', {
        ...row,
        id: this.uuid(),
        eventId: id,
        docId: doc.id,
        date,
        no,
        journalNo,
        kind,
        label: labels[kind],
        reverses: details.originalKind
      })
    for (const row of this.moves) db.put('moves', row)
    for (const { after: b } of this.bills.values()) {
      check(
        b.left >= 0 && b.left === b.amount + b.adjusted - b.paid,
        'Sisa tagihan tidak sesuai dengan rincian.'
      )
      db.put('bills', b)
      db.put('billHistory', { id: this.uuid(), billId: b.id, eventId: id, docId: doc.id, date, state: b })
    }
    return { id, docId: doc.id, no, journalNo, change: details.change || 0 }
  }
}
