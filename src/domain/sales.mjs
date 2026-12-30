import { check, day, str, quantity, safe, money, portion, rows, choice, sum } from './numbers.mjs'
import { quote, requiredMaterials } from './pricing.mjs'
import { identity } from './posting.mjs'
import { salesAccount, cogsAccount } from './accounts.mjs'
import { refund } from './purchase.mjs'

export const openStages = [
  'new',
  'processing',
  'design',
  'approval',
  'revision',
  'approved',
  'print',
  'finishing',
  'ready'
]

export function openJob(t, id = t.input.docId) {
  const d = t.load(id, ['order'])
  check(openStages.includes(d.stage), 'Pekerjaan tidak terbuka lagi.')
  return d
}

export function jobLine(d, index) {
  const l = d.lines[index]
  check(Number.isInteger(index) && l && l.kind !== 'goods', 'Pilih baris pekerjaan yang tepat.')
  return l
}

export function usePart(t, d, index, itemId, q, reason = 'Pemakaian produksi') {
  const l = jobLine(d, index)
  const material = t.item(itemId)
  check(
    material.kind === 'material' && material.active && ['print', 'vendor'].includes(l.kind),
    'Hanya bahan terukur untuk produksi atau maklon yang dapat dipakai.'
  )
  check(q > 0, 'Jumlah bahan harus positif.', 'qty')
  const move = t.move(itemId, -q, null, reason, index)
  const amount = -move.amount
  d.parts.push({
    id: move.id,
    index,
    name: material.name,
    unit: material.unit,
    itemId,
    q,
    amount,
    wasteQ: 0,
    loss: 0
  })
  if (d.type === 'sale') {
    l.cogs = safe(l.cogs + amount)
    t.post(cogsAccount[l.kind], amount, l.name)
  } else {
    l.wip = safe((l.wip || 0) + amount)
    d.wip = safe(d.wip + amount)
    t.post('1303', amount, l.name)
  }
}

export function consume(t, input) {
  const d = openJob(t)
  const usage = rows(input.materials, 1)
  for (const p of usage) usePart(t, d, p.index, p.itemId, quantity(p.qty))
  t.details.materials = d.parts.slice(-usage.length)
  if (d.stage === 'new') d.stage = 'processing'
}

export function sale(t, input) {
  const d = t.create()
  Object.assign(
    d,
    quote(input, id => t.item(id))
  )
  if (d.type === 'order') {
    Object.assign(d, identity(input), {
      stage: 'new',
      title: str(input.title, 'Nama pekerjaan', false, 180),
      deadline: input.deadline ? day(input.deadline, 'Tenggat') : '',
      brief: str(input.brief, 'Brief', false, 2500),
      revisionLimit: money(input.revisionLimit, 'revisionLimit'),
      designType: str(input.designType, 'Jenis desain', false, 80)
    })
    check(!d.deadline || d.deadline >= t.date, 'Tenggat mendahului pesanan.', 'deadline')
    d.paid = d.advance = t.payments(input, d.total)
    t.post('2103', -d.advance, 'DP ' + d.no)
  } else {
    const materials =
      input.materials == null
        ? requiredMaterials(d.lines)
        : rows(input.materials).map(r => ({ index: r.index, itemId: r.itemId, q: quantity(r.qty) }))
    for (const p of materials) usePart(t, d, p.index, p.itemId, p.q)
    deliver(t, input, d)
  }
}

export function deliver(t, input, direct = null) {
  const d = direct || openJob(t)
  if (!direct) {
    check(
      !d.vendors.some(v => !['received', 'cancelled'].includes(v.stage)),
      'Selesaikan pekerjaan vendor yang terbuka.'
    )
    if (input.materials?.length) {
      for (const p of rows(input.materials)) usePart(t, d, p.index, p.itemId, quantity(p.qty))
    }
    const missing = requiredMaterials(d.lines).filter(
      p => !d.parts.some(x => x.index === p.index && x.itemId === p.itemId)
    )
    check(
      !missing.length || input.noMaterials === true,
      'Periksa bahan yang belum dicatat sebelum menyerahkan pesanan.',
      'materials'
    )
  }
  const paid = t.payments(input, d.total - d.advance, 1, true)
  const left = d.total - d.advance - paid
  if (left > 0) {
    Object.assign(d, identity({ party: input.party || d.party, phone: input.phone || d.phone }, true))
    d.due = input.due
    t.openBill('ar', left, d)
  }
  t.post('2103', d.advance, 'Penerapan DP')
  d.applied = d.advance
  d.advance = 0
  d.paid = safe(d.paid + paid)
  d.change = t.details.change
  for (const [i, l] of d.lines.entries()) {
    t.post(salesAccount[l.kind], -l.gross, l.name)
    t.post('4191', l.cut, l.name)
    t.post('4105', -l.add, l.name)
    if (l.kind === 'goods') {
      l.cogs = -t.move(l.itemId, -l.baseQ, null, 'Penyerahan ' + d.no, i).amount
      t.post(cogsAccount.goods, l.cogs, l.name)
    }
    if (l.wip) {
      l.cogs += l.wip
      t.post(cogsAccount[l.kind], l.wip, l.name)
      t.post('1303', -l.wip, l.name)
      d.wip -= l.wip
      l.wip = 0
    }
  }
  check(d.wip === 0, 'Biaya pekerjaan belum selesai dialokasikan.')
  d.stage = 'delivered'
  d.deliveryDate = t.date
  d.deliveryNo = t.no
  t.effect('sales', d.total)
  t.effect(
    'cogs',
    sum(d.lines, l => l.cogs)
  )
}

export function cancelOrder(t, input) {
  const d = openJob(t)
  check(t.reason, 'Tuliskan alasan pembatalan.', 'reason')
  check(
    !d.vendors.some(v => !['received', 'cancelled'].includes(v.stage)),
    'Selesaikan pekerjaan vendor yang terbuka.'
  )
  t.post('2103', d.advance)
  refund(t, 'toBuyer', d.advance, input)
  t.post('1303', -d.wip)
  t.post('6109', d.wip, t.reason)
  d.cancelCost = d.wip
  d.advance = d.wip = 0
  d.lines.forEach(l => {
    l.wip = 0
  })
  d.stage = 'cancelled'
}

export function saleReturn(t, input) {
  const d = t.load(input.docId, ['sale', 'order'])
  check(
    t.reason && d.stage === 'delivered',
    'Pilih penjualan yang diserahkan dan isi alasan retur.',
    'reason'
  )
  const l = d.lines[input.index]
  check(Number.isInteger(input.index) && l, 'Pilih baris yang diretur.')
  const q = quantity(input.qty)
  check(l.returnedQ + q <= l.q, 'Retur melebihi jumlah penyerahan.', 'qty')
  const credit = portion(l.net, l.returnedQ, q, l.q)
  t.post('4192', credit, l.name)
  let cost = 0
  if (l.kind === 'goods') {
    const base = portion(l.baseQ, l.returnedQ, q, l.q)
    cost = portion(l.cogs, l.returnedQ, q, l.q)
    if (input.damaged === true) t.post('6109', cost, t.reason)
    else t.move(l.itemId, base, cost, 'Retur ' + d.no, input.index)
    t.post(cogsAccount.goods, -cost, l.name)
  }
  l.returnedQ += q
  l.returnCost = (l.returnCost || 0) + cost
  l.returnValue = (l.returnValue || 0) + credit
  d.returns += credit
  t.details.line = { index: input.index, q, credit, cost, damaged: input.damaged === true }
  t.effect('sales', -credit)
  t.effect('cogs', -cost)
  refund(t, 'toBuyer', t.reduceBills(['ar'], credit), input)
}
