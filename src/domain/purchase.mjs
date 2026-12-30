import { check, choice, day, quantity, money, portion, safe, sum, rows, str, allocate } from './numbers.mjs'
import { identity } from './posting.mjs'
import { quote, stockTypes } from './pricing.mjs'

export function purchase(t, input) {
  const d = t.create()
  const order = quote(input, id => t.item(id), true)
  Object.assign(d, order, identity(input), {
    stage: input.shipping ? 'shipping' : 'ordered',
    source: str(input.source, 'Sumber', false, 80),
    store: str(input.store, 'Marketplace', false, 80),
    tracking: str(input.tracking, 'Resi', false, 150),
    invoice: str(input.invoice, 'Faktur', false, 150),
    reference: t.reference,
    goods: order.total,
    total: safe(order.total + order.expense),
    received: 0,
    receivedNet: 0,
    cancelled: 0,
    due: input.due ? day(input.due) : ''
  })
  const costs = allocate(d.expense, order.total ? d.lines.map(l => l.net) : d.lines.map(l => l.q))
  d.lines.forEach((l, i) => {
    l.expense = costs[i]
  })
  const paid = t.payments(input, d.total, -1)
  d.paid = d.advance = paid
  t.post('1202', paid, 'Uang muka pembelian')
  if (input.receive === true) receive(t, { ...input, full: true }, d)
}

function receive(t, input, d) {
  const list = input.full
    ? d.lines.map((l, index) => ({ index, q: l.q - l.receivedQ })).filter(r => r.q)
    : rows(input.receipts, 1).map(r => ({ index: r.index, q: quantity(r.qty) }))
  check(list.length > 0 && new Set(list.map(r => r.index)).size === list.length, 'Periksa baris penerimaan.')
  let goods = 0,
    expense = 0
  const detail = []
  for (const { index, q } of list) {
    const l = d.lines[index]
    check(
      Number.isInteger(index) && l && q > 0 && l.receivedQ + q <= l.q,
      'Penerimaan melebihi jumlah pesanan.',
      'qty'
    )
    const amount = portion(l.net, l.receivedQ, q, l.q)
    const other = portion(l.expense, l.receivedQ, q, l.q)
    const base = portion(l.baseQ, l.receivedQ, q, l.q)
    if (stockTypes.includes(l.kind)) {
      check(base > 0, 'Jumlah yang diterima di bawah ketelitian satuan stok.')
      t.move(l.itemId, base, amount, 'Penerimaan ' + d.no, index)
    } else {
      t.post(l.kind === 'ink' ? '6101' : '6199', amount, l.name)
    }
    t.post('6199', other, 'Biaya nonperolehan')
    l.receivedQ += q
    l.posted = safe((l.posted || 0) + amount)
    l.receivedBase = safe((l.receivedBase || 0) + base)
    goods = safe(goods + amount)
    expense = safe(expense + other)
    detail.push({ index, q, base, amount, other })
  }
  const total = safe(goods + expense)
  const applied = Math.min(total, d.advance)
  t.post('1202', -applied, 'Penerapan uang muka')
  d.advance -= applied
  const paid = t.kind === 'receipt' ? t.payments(input, total - applied, -1) : 0
  d.paid += paid
  d.received = safe(d.received + total)
  d.receivedNet = safe(d.receivedNet + goods)
  const debt = total - applied - paid
  if (debt) {
    d.party = str(input.party || d.party, 'Nama kreditur', true, 150)
    d.due = input.due || d.due
    t.openBill('ap', debt, { ...d, note: t.note || d.note })
  }
  d.stage = d.lines.every(l => l.q === l.receivedQ) ? 'received' : 'partial'
  t.details.receipt = { lines: detail, goods, expense, applied, paid, debt }
  t.effect('purchased', goods)
}

export function shipment(t, input) {
  const d = t.load(input.docId, ['purchase'])
  check(['ordered', 'shipping', 'partial'].includes(d.stage), 'Pesanan sudah selesai atau dibatalkan.')
  const tracking = str(input.tracking ?? d.tracking, 'Resi', false, 150)
  const invoice = str(input.invoice ?? d.invoice, 'Faktur', false, 150)
  const reference = input.reference == null ? d.reference : t.reference
  check(
    d.stage === 'ordered' || tracking !== d.tracking || invoice !== d.invoice || reference !== d.reference,
    'Rincian pengiriman belum berubah.',
    'tracking'
  )
  if (d.stage === 'ordered') d.stage = 'shipping'
  Object.assign(d, { tracking, invoice, reference })
  t.details.shipment = { tracking, invoice, reference }
}

export function receipt(t, input) {
  const d = t.load(input.docId, ['purchase'])
  check(['ordered', 'shipping', 'partial'].includes(d.stage), 'Sisa pesanan tidak dapat diterima lagi.')
  receive(t, input, d)
}

export function advance(t, input) {
  const d = t.load(input.docId, ['purchase', 'order'])
  const buying = d.type === 'purchase'
  check(
    !['delivered', 'cancelled', 'received', 'closed'].includes(d.stage),
    'Dokumen ini tidak menerima uang muka. Gunakan menu tagihan untuk pelunasan.'
  )
  if (buying)
    check(
      !t.db.list('bills', { docId: d.id }).some(b => !b.void && b.left && b.type === 'ap'),
      'Lunasi tagihan penerimaan terlebih dahulu.'
    )
  const max = buying ? d.total - d.received - d.advance : d.total - d.advance
  const paid = t.payments(input, max, buying ? -1 : 1)
  check(paid > 0, 'Masukkan nominal uang muka.', 'paid')
  d.paid += paid
  d.advance += paid
  t.post(buying ? '1202' : '2103', buying ? paid : -paid)
}

export function refund(t, type, amount, input) {
  const d = t.doc
  const value = money(input.refund, 'refund')
  check(value <= amount, 'Nominal refund melebihi hak pengembalian.', 'refund')
  if (!amount) return
  d.refundTotal = safe((d.refundTotal || 0) + amount)
  check(d.refundTotal <= d.paid, 'Nilai refund melampaui pembayaran.')
  const buyer = type === 'toBuyer'
  if (value) {
    t.cash(input.account, buyer ? -value : value, 'Pengembalian dana')
    d.refunded = safe((d.refunded || 0) + value)
  }
  if (amount > value) {
    t.openBill(
      type,
      amount - value,
      {
        party: input.party || d.party || 'Refund ' + d.no,
        phone: d.phone,
        due: input.due || t.date,
        note: t.reason
      },
      'refund'
    )
  }
  t.details.refund = { amount, paid: value }
}

export function cancelPurchase(t, input) {
  const d = t.load(input.docId, ['purchase'])
  check(t.reason, 'Tuliskan alasan pembatalan.', 'reason')
  check(['ordered', 'shipping', 'partial'].includes(d.stage), 'Pembelian ini tidak memiliki sisa pesanan.')
  d.cancelled = d.total - d.received
  d.stage = d.lines.some(l => l.receivedQ) ? 'closed' : 'cancelled'
  t.post('1202', -d.advance)
  refund(t, 'fromVendor', d.advance, input)
  d.advance = 0
}

export function purchaseReturn(t, input) {
  const d = t.load(input.docId, ['purchase'])
  check(t.reason, 'Tuliskan alasan retur.', 'reason')
  const l = d.lines[input.index]
  check(Number.isInteger(input.index) && l?.receivedQ, 'Pilih barang yang sudah diterima.')
  const q = quantity(input.qty)
  check(l.returnedQ + q <= l.receivedQ, 'Retur melebihi jumlah yang diterima.', 'qty')
  const credit = portion(l.net, l.returnedQ, q, l.q)
  const base = portion(l.baseQ, l.returnedQ, q, l.q)
  let cost = credit
  if (stockTypes.includes(l.kind)) {
    cost = -t.move(l.itemId, -base, null, t.reason, input.index).amount
    t.post('6112', cost - credit, 'Selisih nilai buku dan kredit')
  } else t.post(l.kind === 'ink' ? '6101' : '6199', -credit, t.reason)
  l.returnedQ += q
  d.returns += credit
  t.details.line = { index: input.index, q, credit, cost }
  refund(t, 'fromVendor', t.reduceBills(['ap'], credit), input)
  t.effect('purchased', -credit)
}
