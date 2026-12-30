import {
  Q,
  check,
  choice,
  money,
  quantity,
  price,
  share,
  sum,
  safe,
  allocate,
  rows,
  str,
  units
} from './numbers.mjs'

export const kinds = {
  goods: 'Barang jadi',
  print: 'Hasil produksi',
  service: 'Jasa desain',
  vendor: 'Maklon',
  material: 'Bahan terukur',
  ink: 'Tinta',
  supply: 'Bahan tanpa stok'
}
export const stockTypes = ['goods', 'material']
export const sellTypes = ['goods', 'print', 'service', 'vendor']
export const buyTypes = ['goods', 'material', 'ink', 'supply']
export const methods = { unit: 'Per satuan', m: 'Panjang (m)', m2: 'Luas (m²)', manual: 'Manual' }

export function itemData(i) {
  return {
    ...i,
    min: units(i.min),
    factor: units(i.factor),
    step: units(i.step),
    minSize: units(i.minSize),
    parts: i.parts.map(p => ({ ...p, qty: units(p.q) }))
  }
}

export function product(input, previous, get) {
  const kind = choice(input.kind, Object.keys(kinds), 'Jenis')
  const tracked = stockTypes.includes(kind)
  const unit = str(input.unit, 'Satuan', true, 32)
  const method = sellTypes.includes(kind)
    ? choice(input.method || 'unit', Object.keys(methods), 'Harga')
    : 'unit'
  const parts = ['print', 'vendor'].includes(kind)
    ? rows(input.parts || [], 0, 80).map(p => {
        const source = get(p.itemId)
        check(
          source?.kind === 'material' && source.active,
          'Komposisi hanya menggunakan bahan terukur aktif.'
        )
        return { itemId: source.id, q: quantity(p.qty), bySize: p.bySize === true }
      })
    : []
  check(
    new Set(parts.map(x => x.itemId)).size === parts.length,
    'Bahan yang sama cukup satu kali dalam komposisi.'
  )
  return {
    code: str(input.code, 'Kode', true, 64).toUpperCase(),
    name: str(input.name, 'Nama', true, 150),
    barcode: str(input.barcode, 'Barcode', false, 100),
    kind,
    unit,
    method,
    category: str(input.category, 'Kategori', false, 100),
    note: str(input.note, 'Deskripsi', false, 1500),
    rate: money(input.rate, 'rate'),
    cost: money(input.cost, 'cost'),
    min: tracked ? quantity(input.min, 'min', true) : 0,
    pack: tracked ? str(input.pack, 'Nama kemasan', false, 40) : '',
    factor: tracked ? quantity(input.factor || 1, 'factor') : Q,
    ink: kind === 'print' && input.ink != null && input.ink !== '' ? money(input.ink, 'ink') : null,
    step: quantity(input.step, 'step', true),
    minSize: quantity(input.minSize, 'minSize', true),
    minPrice: money(input.minPrice, 'minPrice'),
    parts,
    active: input.active === undefined ? (previous?.active ?? true) : input.active === true
  }
}

function discount(base, val, mode, field) {
  const pct = mode === 'percent' ? quantity(val, field, true) : 0
  check(pct <= 100 * Q, 'Diskon maksimum 100%.', field)
  const n = mode === 'percent' ? share(base, pct, 100 * Q) : money(val, field)
  check(n <= base, 'Diskon melebihi nilai yang dipotong.', field)
  return n
}

function roundUp(q, step) {
  return step > 0 ? safe(((BigInt(q) + BigInt(step) - 1n) / BigInt(step)) * BigInt(step)) : q
}

// Dimensions are entered in cm. Keep the original and rounded cm separately.
// There are 10,000 cm² per m². Round money only after multiplying the quantity.
export function measure(line, item, q, field = '') {
  if (item.method !== 'm' && item.method !== 'm2') return { billed: q, actual: q }
  const area = item.method === 'm2'
  const length = quantity(line.length, field + 'length')
  const width = area ? quantity(line.width, field + 'width') : 0
  const lengthBill = roundUp(length, item.step)
  const widthBill = roundUp(width, item.step)
  const size = (l, w) => (area ? safe((BigInt(l) * BigInt(w) + 50000000n) / 100000000n) : share(l, 1, 100))
  const per = Math.max(size(lengthBill, widthBill), item.minSize || 0)
  const billed = price(per, q)
  check(billed > 0, 'Ukuran terlalu kecil untuk satuan penagihan.', field + 'length')
  return { length, width, lengthBill, widthBill, billed, per, actual: price(size(length, width), q) }
}

export function quote(data, get, purchase = false) {
  const lines = rows(data.lines, 1).map((row, i) => {
    const f = 'lines.' + i + '.'
    const item = get(row.itemId)
    check(
      item?.active && (purchase ? buyTypes : sellTypes).includes(item.kind),
      'Item di baris ' + (i + 1) + ' tidak tersedia.',
      f + 'itemId'
    )
    const q = quantity(row.qty, f + 'qty')
    const rate = money(row.rate ?? (purchase ? item.cost : item.rate), f + 'rate')
    const dim = purchase ? { billed: q, actual: q } : measure(row, item, q, f)
    const extra = purchase ? 0 : money(row.extra, f + 'extra')
    const gross = safe(Math.max(purchase ? 0 : item.minPrice, price(rate, dim.billed)) + extra)
    const cut = discount(gross, row.discount, row.discountMode, f + 'discount')
    const tracked = stockTypes.includes(item.kind)
    let factor = Q
    if (purchase && tracked && row.pack === true) {
      factor = row.factor != null ? quantity(row.factor, f + 'factor') : item.factor
      if (row.toArea === true) {
        check(['m2', 'm²'].includes(item.unit), 'Satuan dasar harus m² untuk konversi luas.')
        factor = price(factor, quantity(row.rollWidth, f + 'rollWidth'))
      }
    }
    const baseQ = purchase ? price(q, factor) : item.kind === 'goods' ? dim.actual : q
    check(baseQ > 0, 'Jumlah dalam satuan dasar terlalu kecil.', f + 'qty')
    const materials = purchase
      ? []
      : item.parts.map(p => ({
          itemId: p.itemId,
          q: price(p.q, p.bySize ? dim.actual : q)
        }))
    return {
      itemId: item.id,
      name: item.name,
      code: item.code,
      kind: item.kind,
      category: item.category,
      unit: item.unit,
      method: item.method,
      q,
      rate,
      ...dim,
      extra,
      gross,
      cut,
      baseQ,
      factor,
      materials,
      pack: purchase && row.pack === true ? item.pack || 'kemasan' : '',
      inkEstimate: !purchase && item.ink != null ? price(item.ink, q) : null,
      customRate: rate !== (purchase ? item.cost : item.rate),
      note: str(row.note, 'Spesifikasi'),
      receivedQ: 0,
      returnedQ: 0,
      cogs: 0
    }
  })
  const gross = sum(lines, l => l.gross)
  const weights = lines.map(l => l.gross - l.cut)
  const docDiscount = discount(sum(weights), data.discount, data.discountMode, 'discount')
  const cuts = allocate(docDiscount, weights)
  const net = weights.map((w, i) => w - cuts[i])
  const freight = purchase ? money(data.freight, 'freight') : 0
  const service = purchase ? money(data.service, 'service') : 0
  const surcharge = purchase ? safe(freight + service) : money(data.surcharge, 'surcharge')
  const expense = purchase ? money(data.expense, 'expense') : 0
  const adds = allocate(surcharge, sum(net) ? net : lines.map(l => l.q))
  lines.forEach((l, i) => {
    l.cut += cuts[i]
    l.add = adds[i]
    l.net = safe(net[i] + adds[i])
  })
  const total = sum(lines, l => l.net)
  return {
    lines,
    gross,
    cut: safe(docDiscount + gross - sum(weights)),
    surcharge,
    freight,
    service,
    expense,
    total
  }
}

export function requiredMaterials(lines) {
  return lines.flatMap((line, index) => line.materials.map(p => ({ ...p, index })))
}

export function simulate(lines, stock) {
  const needs = new Map()
  const belowCost = []
  let ink = 0,
    known = 0,
    unpricedInk = false,
    incomplete = false
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'print' && line.inkEstimate == null) unpricedInk = true
    if (line.inkEstimate) ink = safe(ink + line.inkEstimate)
    if (['print', 'vendor'].includes(line.kind) && !line.materials.length) incomplete = true
    const parts = line.kind === 'goods' ? [{ itemId: line.itemId, q: line.baseQ }] : line.materials
    let lineCost = 0
    for (const p of parts) {
      needs.set(p.itemId, safe((needs.get(p.itemId) || 0) + p.q))
      const balance = stock(p.itemId)
      if (balance?.qty) lineCost = safe(lineCost + share(balance.value, p.q, balance.qty))
    }
    if (lineCost > line.net) belowCost.push(index)
  }
  const usage = Array.from(needs, ([id, q]) => {
    const balance = stock(id)
    const cost = balance?.qty ? share(balance.value, q, balance.qty) : 0
    known = safe(known + cost)
    return { itemId: id, q, cost, shortage: Math.max(0, q - (balance?.qty || 0)) }
  })
  return {
    usage,
    known,
    ink,
    unpricedInk,
    incomplete,
    belowCost,
    margin: sum(lines, x => x.net) - known - ink
  }
}
