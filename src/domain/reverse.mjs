import { check } from './numbers.mjs'
import { assertPeriod } from './posting.mjs'

// Undo the latest still-effective event of the source document. A later
// receipt or issue can change the moving average, so never overwrite it.
export function reverse(t, input) {
  const db = t.db
  const original = db.get('events', input.eventId)
  check(
    original && original.kind !== 'reverse' && !original.reversedBy,
    'Transaksi tidak dapat dibalik lagi.'
  )
  check(t.reason, 'Tuliskan alasan pembalikan.', 'reason')
  assertPeriod(t.profile, original.date)
  if (original.kind === 'opening')
    check(
      t.date === original.date,
      'Tanggal pembalikan saldo awal harus sama dengan tanggal pembukaan.',
      'date'
    )
  const current = t.load(original.docId)
  const latest = db
    .list('events', { docId: current.id }, { reverse: true })
    .find(e => !e.reversedBy && e.kind !== 'reverse')
  check(latest?.id === original.id, 'Selesaikan dokumen terkait ' + latest?.no + ' terlebih dahulu.')
  if (original.kind === 'consume' || (original.kind === 'waste' && original.details.waste?.itemId)) {
    check(
      input.correctError === true,
      'Bahan terpakai tidak otomatis kembali. Konfirmasi kesalahan pencatatan terlebih dahulu.'
    )
  }
  const moves = db.list('moves', { eventId: original.id }, { reverse: true })
  const reviewed = new Set()
  for (const row of moves) {
    if (!reviewed.has(row.itemId)) {
      const history = db.list('moves', { itemId: row.itemId }, { reverse: true })
      for (const newer of history) {
        if (newer.eventId === original.id) break
        const next = db.get('events', newer.eventId)
        check(
          next?.reversedBy || next?.kind === 'reverse',
          'Biaya ' + row.name + ' dipakai oleh ' + newer.no + '. Selesaikan mutasi tersebut terlebih dahulu.'
        )
      }
      reviewed.add(row.itemId)
    }
    t.move(row.itemId, -row.delta, -row.amount, 'Pembalikan ' + original.no, row.line)
  }
  // All original lines, including inventory, are reversed exactly once.
  t.journal = db.list('ledger', { eventId: original.id }).map(row => ({
    account: row.account,
    debit: row.credit,
    credit: row.debit,
    memo: 'Pembalikan ' + original.no,
    cash: row.cash
  }))
  for (const change of original.bills) {
    const b = db.get('bills', change.after.id)
    check(b && b.left === change.after.left && b.paid === change.after.paid, 'Tagihan sudah berubah.')
    t.bills.set(b.id, {
      before: b,
      after: change.before || { ...b, void: true, left: 0, adjusted: b.paid - b.amount }
    })
  }
  for (const [key, value] of Object.entries(original.effects)) t.effect(key, -value)
  t.doc = original.before ? { ...original.before } : { ...current, stage: 'reversed', reversedBy: t.no }
  if (original.kind === 'opening') {
    t.profile.opening = ''
    t.profile.previousOpening = current.id
    db.put('settings', t.profile)
  }
  t.voids = original.id
  t.details.originalKind = original.kind
  t.details.original = original.no
  db.put('events', { ...original, reversedBy: t.id })
}
