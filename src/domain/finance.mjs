import { check, choice, str, rows, money, quantity, sum, safe } from './numbers.mjs'
import { incoming } from './accounts.mjs'
import { identity } from './posting.mjs'
import { stockTypes } from './pricing.mjs'

export function opening(t, input) {
  const profile = t.profile
  check(!profile.opening, 'Saldo awal telah dikonfirmasi.')
  const d = t.create()
  const seen = new Set()
  for (const c of rows(input.cash || [])) {
    check(!seen.has(c.account), 'Akun saldo awal ganda.')
    seen.add(c.account)
    t.cash(c.account, money(c.amount))
  }
  for (const s of rows(input.stocks || [])) {
    check(!seen.has(s.itemId), 'Item saldo awal ganda.')
    seen.add(s.itemId)
    check(t.item(s.itemId).active, 'Item tidak aktif.')
    t.move(s.itemId, quantity(s.qty), money(s.value, 'value'), 'Saldo awal')
  }
  for (const b of rows(input.bills || [])) {
    const type = choice(b.type, ['ar', 'ap', 'loan'])
    t.openBill(type, money(b.amount, 'amount', true), b, 'opening')
  }
  d.total = sum(t.journal, line => line.debit - line.credit)
  t.post('3101', -d.total, 'Ekuitas awal')
  t.details.equity = d.total
  profile.opening = d.id
  t.db.put('settings', profile)
}

export function finance(t, input) {
  const d = t.create()
  const amount = money(input.amount, 'amount', true)
  d.total = amount
  const action = t.kind
  Object.assign(d, identity(input))
  d.reference = t.reference
  if (action === 'transfer') {
    const fee = money(input.fee, 'fee')
    check(input.account !== input.to, 'Pilih dua akun yang berbeda.', 'to')
    t.cash(input.account, -safe(amount + fee))
    t.cash(input.to, amount)
    t.post('6105', fee, 'Biaya transfer')
    Object.assign(d, { fee, from: input.account, to: input.to })
  } else if (action === 'manualBill') {
    const type = choice(input.type, ['ar', 'ap', 'loan'])
    const counter = t.db.get('accounts', input.counter)
    check(
      counter?.active &&
        (counter.cash ||
          (type === 'ar'
            ? counter.id.startsWith('42')
            : type === 'ap' && (counter.id.startsWith('61') || counter.id === '1401'))),
      'Pilih akun lawan yang sesuai.',
      'counter'
    )
    if (t.reference) {
      const no = t.reference.toUpperCase()
      const document = t.db.list('docs', { no })[0]
      const existing = t.db.list('bills', { no })[0]
      check(
        (!document || document.stage === 'reversed') && (!existing || existing.void),
        'Referensi sudah terdaftar. Gunakan tagihan dari dokumen asal.',
        'reference'
      )
      const prior = t.db.get('settings', 'ref:' + t.reference.toLowerCase())
      check(
        !prior || t.db.get('docs', prior.docId)?.stage === 'reversed',
        'Referensi tagihan ini sudah dipakai.',
        'reference'
      )
      t.db.put('settings', { id: 'ref:' + t.reference.toLowerCase(), docId: d.id })
    }
    d.counter = counter.id
    d.due = input.due
    d.billType = type
    t.openBill(type, amount, input)
    t.post(counter.id, incoming(type) ? -amount : amount, d.party)
  } else {
    const sign = ['income', 'capital'].includes(action) ? 1 : -1
    let account = action === 'capital' ? '3102' : '3103'
    if (['expense', 'income'].includes(action)) {
      const category = t.db.get('categories', input.category)
      check(category && category.type === action, 'Pilih kategori yang sesuai.', 'category')
      account = category.account
      d.category = category.name
      d.categoryId = category.id
    }
    d.account = input.account
    d.counter = account
    d.paid = amount
    t.cash(input.account, sign * amount)
    t.post(account, -sign * amount, d.category)
  }
}

export function pay(t, input) {
  const row = t.db.get('bills', input.billId)
  check(row && !row.void, 'Tagihan tidak ditemukan.')
  const d = t.load(row.docId)
  const bill = t.readBill(row.id)
  const amount = money(input.amount, 'amount', true)
  check(amount <= bill.left, 'Pembayaran melebihi sisa tagihan.', 'amount')
  const interest = money(input.interest, 'interest')
  check(!interest || ['ap', 'loan'].includes(bill.type), 'Bunga hanya berlaku untuk utang.', 'interest')
  const sign = incoming(bill.type) ? 1 : -1
  t.cash(input.account, safe(sign * amount - interest), t.reference)
  t.post(bill.account, -sign * amount, bill.party)
  t.post('6110', interest)
  bill.paid += amount
  bill.left -= amount
  if (bill.purpose === 'main') d.paid = safe(d.paid + amount)
  if (['fromVendor', 'toBuyer'].includes(bill.type)) {
    d.refunded = safe((d.refunded || 0) + amount)
  }
  if (bill.purpose.startsWith('cost:')) {
    const cost = d.costs.find(c => 'cost:' + c.id === bill.purpose)
    check(cost, 'Biaya terkait tidak ditemukan.')
    cost.paid += amount
  }
  t.details = {
    amount,
    interest,
    account: input.account,
    billId: bill.id,
    party: bill.party,
    billNo: bill.no
  }
}

export function adjustment(t, input) {
  const d = t.create()
  check(t.reason, 'Alasan penyesuaian wajib diisi.', 'reason')
  const q = quantity(input.qty)
  const item = t.item(input.itemId)
  check(stockTypes.includes(item.kind) && item.active, 'Item tidak dapat disesuaikan.')
  const add = choice(input.direction, ['in', 'out']) === 'in'
  const move = t.move(item.id, add ? q : -q, add ? money(input.value, 'value') : null, t.reason)
  t.post(add ? '4203' : '6109', -move.amount, t.reason)
  d.total = Math.abs(move.amount)
  d.itemId = item.id
  d.direction = input.direction
  d.qty = q
  d.reason = t.reason
}
