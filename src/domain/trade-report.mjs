import { portion, units, safe } from './numbers.mjs'
import { labels, stageNames } from './accounts.mjs'

export function allocatedPayment(d) {
  return d.stage === 'reversed' ? 0 : d.paid - (d.refundTotal || 0)
}

export function outstanding(d) {
  if (['cancelled', 'reversed'].includes(d.stage)) return 0
  return Math.max(0, d.total - (d.cancelled || 0) - d.returns - allocatedPayment(d))
}

export function paymentState(d) {
  if (['cancelled', 'reversed'].includes(d.stage)) return stageNames[d.stage]
  if (!['sale', 'purchase', 'order'].includes(d.type)) return '—'
  if (!outstanding(d)) return 'Lunas'
  if (!allocatedPayment(d)) return 'Belum dibayar'
  return d.type === 'order' && d.stage !== 'delivered' ? 'DP' : 'Sebagian'
}

// A sale only appears when delivered. A later return, reversal or cost
// reclassification changes just the period in which it was posted.
function saleLine(doc, index) {
  if (doc?.stage !== 'delivered') return [0, 0, 0, 0, 0, 0, 0]
  const l = doc.lines[index]
  return [
    l.q - l.returnedQ,
    l.gross,
    l.cut,
    l.add,
    l.returnValue || 0,
    l.net - (l.returnValue || 0),
    l.cogs - (l.returnCost || 0)
  ]
}

function purchaseLine(doc, index) {
  if (!doc || doc.stage === 'reversed') return [0, 0, 0, 0, 0]
  const l = doc.lines[index]
  const closed = ['closed', 'cancelled'].includes(doc.stage)
  const refund = portion(l.net, 0, l.returnedQ, l.q)
  return [
    closed ? l.receivedQ : l.q,
    l.receivedQ,
    l.returnedQ,
    closed ? l.posted || 0 : l.net,
    (l.posted || 0) - refund
  ]
}

export function tradeReport(db, input, { layout, add, matches, itemOK }) {
  const { type, from, until, status } = input
  const buy = type === 'purchases'
  const snapshot = buy ? purchaseLine : saleLine
  const best = new Map()
  if (type === 'best')
    layout(['Item', 'Kategori', 'Jumlah', 'Omzet bersih', 'HPP', 'Laba kotor'], [3, 4, 5], [2])
  else if (buy)
    layout(
      [
        'Tanggal',
        'Nomor',
        'Pihak',
        'Item',
        'Dipesan',
        'Diterima',
        'Retur',
        'Nilai pesanan',
        'Diterima neto',
        'Dibayar dok.',
        'Refund dok.',
        'Sisa dok.',
        'Status',
        'Peristiwa'
      ],
      [7, 8, 9, 10, 11],
      [4, 5, 6]
    )
  else
    layout(
      [
        'Tanggal',
        'Nomor',
        'Pihak',
        'Item',
        'Jumlah',
        'Bruto',
        'Diskon',
        'Tambahan',
        'Retur',
        'Bersih',
        'HPP',
        'Laba kotor',
        'Dibayar dok.',
        'Refund dok.',
        'Sisa dok.',
        'Peristiwa'
      ],
      [5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      [4]
    )

  const activity = db
    .list('events', {}, { from, until })
    .filter(e => (buy ? e.after.type === 'purchase' : ['sale', 'order'].includes(e.after.type)))
  const final = new Map(activity.map(e => [e.docId, e.after]))
  const shown = new Set()
  for (const e of activity.sort((a, b) => a.date.localeCompare(b.date))) {
    const doc = final.get(e.docId)
    if (status && ![doc.stage, paymentState(doc)].includes(status)) continue
    const base = [doc.no, doc.party, doc.phone, doc.title, e.no]
    const left = outstanding(doc)
    for (const [i, l] of e.after.lines.entries()) {
      if (!itemOK(l) || !matches([...base, l.code, l.name])) continue
      const was = snapshot(e.before, i)
      const delta = snapshot(e.after, i).map((v, j) => v - was[j])
      if (!delta.some(Boolean)) continue
      const head = [e.date, doc.no, doc.party, l.name]
      // Per-document amounts appear once even when filters hide the first line.
      const end = shown.has(doc.id)
        ? [null, null, null]
        : doc.stage === 'reversed'
          ? [0, 0, 0]
          : [doc.paid, doc.refundTotal || 0, left]
      shown.add(doc.id)
      if (buy) {
        const [ordered, received, returned, value, net] = delta
        add(
          [
            ...head,
            units(ordered),
            units(received),
            units(returned),
            value,
            net,
            ...end,
            stageNames[doc.stage],
            labels[e.kind]
          ],
          doc.id
        )
      } else {
        const [qty, gross, discount, extra, returned, net, cogs] = delta
        if (type === 'sales') {
          add(
            [
              ...head,
              units(qty),
              gross,
              discount,
              extra,
              returned,
              net,
              cogs,
              net - cogs,
              ...end,
              labels[e.kind]
            ],
            doc.id
          )
        } else {
          const row = best.get(l.itemId) || [l.name, l.category, 0, 0, 0, 0]
          row[2] = safe(row[2] + qty)
          row[3] = safe(row[3] + net)
          row[4] = safe(row[4] + cogs)
          row[5] = safe(row[3] - row[4])
          best.set(l.itemId, row)
        }
      }
    }
  }
  for (const [id, r] of [...best].sort((a, b) => b[1][3] - a[1][3])) {
    if (r.slice(2).some(Boolean)) {
      r[2] = units(r[2])
      add(r, 'product:' + id)
    }
  }
}
