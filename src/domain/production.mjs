import { check, choice, day, money, quantity, rows, safe, str, portion } from './numbers.mjs'
import { openJob, openStages, jobLine, usePart } from './sales.mjs'
import { balance } from './posting.mjs'
import { cogsAccount } from './accounts.mjs'

export function stage(t, input) {
  const d = openJob(t)
  const next = choice(input.stage, openStages, 'Tahap')
  check(next !== d.stage, 'Pilih tahap yang berbeda.')
  d.stage = next
  t.details.stage = next
}

export function revision(t, input) {
  const d = openJob(t)
  const l = jobLine(d, input.index)
  const amount = money(input.amount)
  check(!amount || input.approved === true, 'Biaya tambahan perlu persetujuan pemesan.')
  check(t.note, 'Tulis catatan revisi.', 'note')
  d.revisions.push({ date: t.date, note: t.note, amount, index: input.index, no: t.no })
  d.stage = 'revision'
  l.gross = safe(l.gross + amount)
  l.net = safe(l.net + amount)
  l.extra = safe(l.extra + amount)
  d.total = safe(d.total + amount)
  d.gross = safe(d.gross + amount)
  d.extraSales = safe(d.extraSales + amount)
}

export function vendor(t, input) {
  const d = openJob(t)
  jobLine(d, input.index)
  const job = {
    id: t.uuid(),
    no: t.no,
    index: input.index,
    party: str(input.party, 'Nama vendor', true, 150),
    note: t.note,
    fee: money(input.amount, 'amount', true),
    freight: money(input.freight, 'freight'),
    deadline: input.deadline ? day(input.deadline) : '',
    stage: 'ordered'
  }
  d.vendors.push(job)
  t.details.vendor = job
}

function directCost(t, d, input) {
  const l = jobLine(d, input.index)
  const amount = money(input.amount, 'amount', true)
  const type = choice(input.costType, ['Maklon', 'Desain', 'Finishing', 'Tenaga langsung', 'Lainnya'])
  const party = str(input.party, 'Nama pihak', type === 'Maklon', 150)
  const paid = t.payments(input, amount, -1)
  const cost = {
    id: t.uuid(),
    no: t.no,
    type,
    index: input.index,
    amount,
    date: t.date,
    party,
    paid,
    vendorId: input.vendorId || '',
    note: t.note
  }
  t.post('1303', amount, type + ' ' + party)
  if (amount > paid) t.openBill('ap', amount - paid, input, 'cost:' + cost.id)
  l.wip = safe((l.wip || 0) + amount)
  d.wip = safe(d.wip + amount)
  d.costs.push(cost)
  t.details.cost = cost
}

export function cost(t, input) {
  directCost(t, openJob(t), input)
}

export function vendorStage(t, input) {
  const d = openJob(t)
  const job = d.vendors.find(v => v.id === input.vendorId)
  check(job && !['received', 'cancelled'].includes(job.stage), 'Pekerjaan vendor tidak tersedia.')
  job.stage = choice(input.stage, ['processing', 'shipping', 'received', 'cancelled'])
  if (job.stage === 'received')
    directCost(t, d, {
      ...input,
      index: job.index,
      amount: safe(job.fee + job.freight),
      party: job.party,
      costType: 'Maklon'
    })
  t.details.vendor = job
}

export function waste(t, input) {
  check(t.reason, 'Penyebab gagal cetak wajib diisi.', 'reason')
  const q = quantity(input.qty)
  const production = input.production === true
  const d = input.docId ? t.load(input.docId, ['order', 'sale']) : t.create()
  check(d.stage !== 'cancelled', 'Pekerjaan sudah dibatalkan.')
  const meta = { q, production, reason: t.reason }
  let amount = 0
  if (input.partId) {
    const part = d.parts.find(p => p.id === input.partId)
    check(part && part.wasteQ + q <= part.q, 'Jumlah melebihi pemakaian yang belum diklasifikasi.')
    amount = portion(part.amount, part.wasteQ, q, part.q)
    part.wasteQ += q
    Object.assign(meta, { partId: part.id, itemId: part.itemId })
    if (!production) {
      const l = d.lines[part.index]
      part.loss += amount
      if (d.stage === 'delivered') {
        check(l.cogs >= amount, 'Biaya produksi tidak mencukupi.')
        t.post(cogsAccount[l.kind], -amount, l.name)
        l.cogs -= amount
        t.effect('cogs', -amount)
      } else {
        check(l.wip >= amount && d.wip >= amount, 'Biaya produksi tidak mencukupi.')
        l.wip -= amount
        d.wip -= amount
        t.post('1303', -amount, l.name)
      }
      t.post('6109', amount, t.reason)
    }
  } else if (production) {
    check(d.type === 'order' && openStages.includes(d.stage), 'Pilih pesanan aktif untuk biaya produksi.')
    usePart(t, d, input.index, input.itemId, q, t.reason)
    const part = d.parts.at(-1)
    part.wasteQ = q
    amount = part.amount
    Object.assign(meta, { itemId: part.itemId, partId: part.id })
  } else {
    const item = t.item(input.itemId)
    check(item.active && item.kind === 'material', 'Pilih bahan terukur aktif.')
    amount = -t.move(input.itemId, -q, null, t.reason).amount
    t.post('6109', amount, t.reason)
    meta.itemId = input.itemId
  }
  if (!input.docId) d.total = amount
  t.effect('waste', amount)
  t.details.waste = { ...meta, amount }
}

export function count(t, input) {
  const draft = t.db.get('drafts', input.draftId)
  check(draft?.type === 'count', 'Draf opname tidak ditemukan atau sudah dikonfirmasi.')
  const d = t.create()
  const data = rows(input.lines || draft.lines, 1, 20000)
  check(data.length === draft.lines.length, 'Daftar opname berubah.')
  d.differences = []
  for (const [i, saved] of draft.lines.entries()) {
    const row = data[i]
    const current = balance(t.db, saved.itemId)
    const item = t.item(saved.itemId)
    check(
      saved.itemId === row.itemId && saved.lastId === (current.last?.id || ''),
      'Ada mutasi baru untuk ' + item.name + '. Periksa ulang jumlah sistem sebelum konfirmasi.'
    )
    check(row.physical != null && String(row.physical).trim(), 'Isi jumlah fisik ' + item.name + '.')
    const physical = quantity(row.physical, 'physical', true)
    const delta = physical - saved.system
    const reason = str(row.reason, 'Alasan selisih ' + item.name, !!delta)
    d.differences.push({
      itemId: item.id,
      name: item.name,
      unit: item.unit,
      system: saved.system,
      physical,
      delta,
      reason
    })
    if (delta) {
      const add = delta > 0 && !current.qty
      check(!add || String(row.value ?? '').trim(), 'Isi nilai penambahan untuk stok yang sebelumnya kosong.')
      const move = t.move(item.id, delta, add ? money(row.value, 'value') : null, reason, i)
      t.post(delta > 0 ? '4203' : '6109', -move.amount, reason)
      d.total = safe(d.total + move.amount)
    }
  }
}
