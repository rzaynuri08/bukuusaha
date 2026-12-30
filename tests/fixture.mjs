import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { Storage } from '../src/main/storage.mjs'
import { submit } from '../src/domain/book.mjs'
import { balance } from '../src/domain/posting.mjs'
import { reconcile, summary } from '../src/domain/reports.mjs'

export const date = '2026-01-04',
  due = '2026-01-20',
  account = '1101',
  party = 'Usaha Uji'
export const cash = { account, amount: 5000000 }
export const line = (item, qty = 1, rate) => ({ itemId: item.id, qty, rate })
export function fixture(t, { db = new Storage(), open = true, starter = true, verify = true } = {}) {
  const exec = (action, data = {}, id = randomUUID()) => {
    const result = submit(db, { id, action, data: { date, ...data } }, randomUUID)
    if (verify)
      assert.deepEqual(
        Object.values(reconcile(db).checks).filter(n => n !== 0),
        [],
        action
      )
    return result
  }
  const doc = r => db.get('docs', r.docId)
  const stock = item => balance(db, item.id)
  const stat = (from = date, until = '2026-12-31') => summary(db, from, until)
  const bill = r => db.list('bills', { docId: r.docId }).find(b => b.left && !b.void)
  exec('init', { name: 'Cetak Uji', start: date, starter })
  if (open) exec('opening', { cash: [cash] })
  const [paper, ink, black, color, banner, design, goods, vendor] = db.list('items')
  const buy = (item, qty, rate, options = {}) =>
    exec('purchase', {
      lines: [line(item, qty, rate)],
      receive: true,
      account,
      paid: qty * rate,
      ...options
    })
  const sell = (item, qty, rate, options = {}) =>
    exec('sale', {
      lines: [line(item, qty, rate)],
      account,
      paid: qty * rate,
      ...options
    })
  t.after(() => {
    if (db.verify) db.verify()
    db.close?.()
  })
  return {
    db,
    exec,
    doc,
    stock,
    stat,
    bill,
    buy,
    sell,
    paper,
    ink,
    black,
    color,
    banner,
    design,
    goods,
    vendor
  }
}
