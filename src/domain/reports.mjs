import { day, today, check, str, sum, safe, share, Q, units } from './numbers.mjs'
import { stockTypes } from './pricing.mjs'
import { labels, stageNames, billNames, incoming } from './accounts.mjs'
import { openStages } from './sales.mjs'
import { paymentState, outstanding, tradeReport } from './trade-report.mjs'
export { paymentState } from './trade-report.mjs'

export function range(from, until) {
  check(day(from, 'Dari') <= day(until, 'Sampai'), 'Tanggal awal melampaui tanggal akhir.')
  return { from, until }
}

function totals(db, from, until) {
  if (db.totals) return db.totals(from, until)
  const out = {}
  for (const row of db.list('ledger', {}, { from, until })) {
    out[row.account] = safe((out[row.account] || 0) + row.debit - row.credit)
  }
  return out
}

function latest(db, table, key, until) {
  if (db.latest) return db.latest(table, until)
  const data = new Map()
  for (const row of db.list(table, {}, { until })) data.set(row[key], row)
  return [...data.values()].reverse()
}

export function stockAt(db, until) {
  const balances = new Map(latest(db, 'moves', 'itemId', until).map(m => [m.itemId, m]))
  return db
    .list('items')
    .filter(item => stockTypes.includes(item.kind) || balances.get(item.id)?.qty)
    .map(item => {
      const last = balances.get(item.id)
      const qty = last?.qty || 0
      const value = last?.value || 0
      const prior = last && qty > 0 && (!stockTypes.includes(item.kind) || last.unit !== item.unit)
      return {
        id: item.id,
        name: prior ? last.name : item.name,
        code: prior && last.code ? last.code : item.code,
        category: prior ? (last.category ?? item.category) : item.category,
        lastId: last?.id || '',
        unit: prior ? last.unit : item.unit,
        min: item.min,
        active: item.active,
        qty,
        value,
        avg: qty ? share(value, Q, qty) : 0,
        low: item.active && qty <= item.min
      }
    })
}

export function billsAt(db, until) {
  return latest(db, 'billHistory', 'billId', until)
    .map(r => r.state)
    .filter(b => !b.void)
    .map(b => ({
      ...b,
      overdue: b.left > 0 && b.due < until,
      status: !b.left ? 'Lunas' : b.paid ? 'Sebagian' : 'Belum dibayar',
      days: b.left ? Math.max(0, (Date.parse(until) - Date.parse(b.due)) / 86400000) : 0
    }))
}

export function docsAt(db, until, type) {
  return latest(db, 'events', 'docId', until)
    .map(e => e.after)
    .filter(d => d.stage !== 'reversed' && (!type || d.type === type))
}

function group(values, prefix) {
  return sum(
    Object.entries(values).filter(([code]) => code.startsWith(prefix)),
    ([, value]) => value
  )
}

export function summary(db, from, until) {
  range(from, until)
  const period = totals(db, from, until)
  const all = totals(db, '1900-01-01', until)
  const opening = db.list('ledger', { cash: true, kind: 'opening' }, { from, until })
  opening.push(
    ...db
      .list('ledger', { cash: true, kind: 'reverse' }, { from, until })
      .filter(l => l.reverses === 'opening')
  )
  const cash = db
    .list('accounts')
    .filter(a => a.cash)
    .map(a => ({
      ...a,
      balance: all[a.id] || 0,
      change:
        (period[a.id] || 0) -
        sum(
          opening.filter(l => l.account === a.id),
          l => l.debit - l.credit
        )
    }))
  const revenue = 0 - group(period, '41')
  const other = 0 - group(period, '42')
  const expenses = group(period, '6')
  const cogs = group(period, '5')
  const gross = revenue - cogs
  const profit = safe(gross + other - expenses)
  const assets = group(all, '1')
  const liabilities = 0 - group(all, '2')
  const earnings = 0 - group(all, '4') - group(all, '5') - group(all, '6')
  const equity = 0 - group(all, '3') + earnings
  const cashTotal = sum(cash, a => a.balance)
  const cashChange = sum(cash, a => a.change)
  let operations
  if (db.operating) operations = db.operating(from, until)
  else {
    const events = db.list('events', {}, { from, until })
    operations = {
      purchased: sum(events, e => e.effects.purchased || 0),
      waste: sum(events, e => e.effects.waste || 0)
    }
  }
  return {
    from,
    until,
    period,
    all,
    cash,
    revenue,
    other,
    expenses,
    cogs,
    gross,
    profit,
    assets,
    liabilities,
    earnings,
    equity,
    cashTotal,
    cashChange,
    cashStart: cashTotal - cashChange,
    inventory: (all['1301'] || 0) + (all['1302'] || 0),
    wip: all['1303'] || 0,
    dp: 0 - (all['2103'] || 0),
    ar: (all['1201'] || 0) + (all['1203'] || 0),
    ap: 0 - ((all['2101'] || 0) + (all['2102'] || 0) + (all['2104'] || 0)),
    prepaid: all['1202'] || 0,
    ...operations
  }
}

// Independently reconcile control accounts with their subledgers. A non-zero
// difference is a hard failure for restore validation, never a balancing entry.
export function reconcile(db, until = '2199-12-31') {
  const s = summary(db, '1900-01-01', until)
  const bills = billsAt(db, until)
  const docs = db.orderSnapshots
    ? [...db.orderSnapshots(until), ...db.orderSnapshots(until, 'purchase')]
    : docsAt(db, until)
  const controls = db.controls
    ? db.controls(until)
    : {
        cash: sum(db.list('ledger', { cash: true }, { until }), l => l.debit - l.credit),
        entries: 0,
        stock: 0,
        bills: 0
      }
  const moves = latest(db, 'moves', 'itemId', until)
  const byAccount = {}
  for (const code of ['1201', '1203', '2101', '2102', '2104']) {
    const balance = sum(
      bills.filter(b => b.account === code),
      b => b.left * (incoming(b.type) ? 1 : -1)
    )
    byAccount[code] = (s.all[code] || 0) - balance
  }
  for (const code of ['1301', '1302']) {
    byAccount[code] =
      (s.all[code] || 0) -
      sum(
        moves.filter(m => m.account === code),
        m => m.value
      )
  }
  const checks = {
    jurnal: sum(Object.values(s.all)),
    neraca: s.assets - s.liabilities - s.equity,
    stok: s.inventory - sum(moves, m => m.value),
    ...byAccount,
    kas: controls.cash - s.cashTotal,
    jurnalBermasalah: controls.entries,
    rantaiStok: controls.stock,
    tagihan: controls.bills,
    produksi: s.wip - sum(docs, d => d.wip),
    dp:
      s.dp -
      sum(
        docs.filter(d => d.type === 'order'),
        d => d.advance
      ),
    belanja:
      s.prepaid -
      sum(
        docs.filter(d => d.type === 'purchase'),
        d => d.advance
      )
  }
  return { ok: Object.values(checks).every(n => n === 0), checks }
}

export function dashboard(db, from, until) {
  const s = summary(db, from, until)
  const stocks = stockAt(db, until)
    .filter(x => x.low)
    .sort((a, b) => a.qty - b.qty)
  const due = billsAt(db, until)
    .filter(b => b.left)
    .sort((a, b) => a.due.localeCompare(b.due))
  const orders = db.orderSnapshots ? db.orderSnapshots(until) : docsAt(db, until, 'order')
  const jobs = orders
    .filter(d => openStages.includes(d.stage))
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
  const count = stage => jobs.filter(d => d.stage === stage).length
  const design = jobs.filter(
    d =>
      ['design', 'approval', 'revision'].includes(d.stage) ||
      (['new', 'processing'].includes(d.stage) && (d.designType || d.lines.some(l => l.kind === 'service')))
  )
  const top = report(db, { from, until, type: 'best' })
  const leaders = top.rows
    .slice(0, 5)
    .map((r, i) => ({ id: top.links[i].slice(8), name: r[0], category: r[1], qty: r[2], net: r[3] }))
    .filter(r => r.net > 0)
  const recent = db
    .list('events', {}, { from, until, reverse: true, limit: 6 })
    .map(e => ({
      id: e.id,
      docId: e.docId,
      no: e.no,
      kind: e.kind,
      date: e.date,
      label: e.after.party || e.after.lines[0]?.name || e.after.category || e.note || labels[e.kind],
      amount:
        e.details.amount ??
        e.details.receipt?.goods ??
        e.effects.sales ??
        e.details.payments?.reduce((a, p) => a + p.amount, 0) ??
        e.after.total
    }))
  return {
    ...s,
    recent,
    leaders,
    design: design.slice(0, 5),
    low: stocks.slice(0, 5),
    lowCount: stocks.length,
    bills: due.slice(0, 5),
    overdue: due.filter(b => b.overdue).length,
    jobs: jobs.slice(0, 6),
    stages: {
      new: count('new'),
      ready: count('ready'),
      active: jobs.length - count('new') - count('ready'),
      unpaid: orders.filter(d => outstanding(d) > 0).length
    },
    series: db.daily?.(from, until) || []
  }
}

export const reportTitles = {
  profit: 'Laba rugi',
  cash: 'Arus kas',
  balance: 'Neraca',
  equity: 'Perubahan ekuitas',
  sales: 'Penjualan',
  purchases: 'Pembelian',
  inventory: 'Nilai persediaan',
  moves: 'Kartu stok',
  bills: 'Utang dan piutang',
  journal: 'Jurnal',
  ledger: 'Buku besar',
  jobs: 'Laba per pesanan',
  best: 'Produk terlaris',
  waste: 'Gagal cetak',
  outsource: 'Maklon',
  design: 'Desain dan revisi',
  age: 'Umur tagihan'
}

export function report(db, input) {
  const { type, from, until } = input
  check(Object.hasOwn(reportTitles, type), 'Laporan tidak dikenal.')
  range(from, until)
  const q = str(input.query, 'Pencarian', false, 140).toLowerCase()
  const matches = list => !q || list.join(' ').toLowerCase().includes(q)
  const accounts = db.list('accounts')
  const names = Object.fromEntries(accounts.map(a => [a.id, a.name]))
  const result = {
    title: reportTitles[type],
    from,
    until,
    columns: [],
    rows: [],
    money: [],
    numbers: [],
    links: []
  }
  function layout(cols, cash = [], numeric = []) {
    result.columns = cols
    result.money = cash
    result.numbers = numeric
  }
  function add(row, link = '') {
    result.rows.push(row)
    result.links.push(link)
  }
  function itemOK(l) {
    return (!input.itemId || input.itemId === l.itemId) && (!input.category || input.category === l.category)
  }
  if (['profit', 'cash', 'balance', 'equity'].includes(type)) {
    const s = summary(db, from, until)
    if (type === 'profit') {
      layout(['Uraian', 'Jumlah'], [1])
      for (const a of accounts.filter(a => a.id.startsWith('41')))
        add([a.name, -(s.period[a.id] || 0)], 'account:' + a.id)
      add(['Penjualan bersih', s.revenue])
      for (const a of accounts.filter(a => a.id.startsWith('5')))
        add([a.name, s.period[a.id] || 0], 'account:' + a.id)
      add(['Total HPP', s.cogs])
      add(['Laba kotor', s.gross])
      for (const a of accounts.filter(a => a.id.startsWith('6') && s.period[a.id]))
        add([a.name, s.period[a.id]], 'account:' + a.id)
      add(['Total beban', s.expenses])
      for (const a of accounts.filter(a => a.id.startsWith('42') && s.period[a.id]))
        add([a.name, -s.period[a.id]], 'account:' + a.id)
      add(['Pendapatan lain', s.other])
      add(['Laba sebelum pajak', s.profit])
    } else if (type === 'equity') {
      layout(['Uraian', 'Nilai'], [1])
      const ownerChanges = -group(s.period, '3')
      const initial = -(s.period['3101'] || 0)
      const change = ownerChanges - initial + s.profit
      add(['Ekuitas awal periode', s.equity - change])
      for (const a of accounts.filter(a => a.id.startsWith('3') && a.id !== '3101')) {
        add([a.name, -(s.period[a.id] || 0)], 'account:' + a.id)
      }
      add(['Laba sebelum pajak', s.profit])
      add(['Perubahan bersih', change])
      add(['Ekuitas akhir periode', s.equity])
    } else if (type === 'balance') {
      layout(['Akun', 'Nama akun', 'Saldo'], [2])
      for (const g of ['1', '2', '3']) {
        for (const a of accounts.filter(x => x.id.startsWith(g))) {
          add([a.id, a.name, (s.all[a.id] || 0) * (g === '1' ? 1 : -1)], 'account:' + a.id)
        }
        if (g === '3') add(['', 'Hasil usaha kumulatif', s.earnings])
        add([
          '',
          { 1: 'Total aset', 2: 'Total kewajiban', 3: 'Total ekuitas' }[g],
          { 1: s.assets, 2: s.liabilities, 3: s.equity }[g]
        ])
      }
      add(['', 'Kewajiban + ekuitas', s.liabilities + s.equity])
      add(['', 'Selisih neraca', s.assets - s.liabilities - s.equity])
    } else {
      layout(['Aktivitas', 'Masuk', 'Keluar', 'Neto'], [1, 2, 3])
      const cash = s.cash.filter(a => !input.account || input.account === a.id)
      const end = sum(cash, a => a.balance)
      const start = end - sum(cash, a => a.change)
      const changes = new Map()
      for (const l of db.list('ledger', { cash: true }, { from, until })) {
        if (input.account && l.account !== input.account) continue
        if (l.kind === 'opening' || l.reverses === 'opening') continue
        const r = changes.get(l.label) || [0, 0]
        r[0] += l.debit
        r[1] += l.credit
        changes.set(l.label, r)
      }
      add(['Saldo awal', null, null, start])
      for (const [name, [dr, cr]] of changes) add([name, dr, cr, dr - cr])
      add(['Perubahan bersih', null, null, end - start])
      add(['Saldo akhir', null, null, end])
    }
  } else if (type === 'inventory') {
    layout(['Kode', 'Nama', 'Satuan', 'Jumlah', 'Rata-rata', 'Nilai stok'], [4, 5], [3])
    for (const l of stockAt(db, until))
      if (itemOK({ ...l, itemId: l.id }) && matches([l.code, l.name, l.category])) {
        add([l.code, l.name, l.unit, units(l.qty), l.avg, l.value], 'stock:' + l.id)
      }
  } else if (type === 'moves') {
    layout(
      [
        'Tanggal',
        'Referensi',
        'Bahan / barang',
        'Alasan',
        'Awal',
        'Masuk',
        'Keluar',
        'Saldo',
        'Biaya/unit',
        'Nilai akhir'
      ],
      [8, 9],
      [4, 5, 6, 7]
    )
    const filter = input.itemId ? { itemId: input.itemId } : {}
    for (const l of db.list('moves', filter, { from, until }))
      if (matches([l.no, l.name, l.reason])) {
        add(
          [
            l.date,
            l.no,
            l.name,
            l.reason,
            units(l.start),
            units(Math.max(0, l.delta)),
            units(Math.max(0, -l.delta)),
            units(l.qty),
            share(l.amount, Q, Math.abs(l.delta)) * Math.sign(l.delta),
            l.value
          ],
          l.docId
        )
      }
  } else if (type === 'bills') {
    layout(
      [
        'Tanggal',
        'Referensi',
        'Pihak',
        'Jenis',
        'Jatuh tempo',
        'Nilai',
        'Koreksi',
        'Dibayar',
        'Sisa',
        'Status',
        'Terlambat'
      ],
      [5, 6, 7, 8],
      [10]
    )
    for (const b of billsAt(db, until))
      if (matches([b.origin, b.no, b.party, b.phone]) && (!input.status || input.status === b.status)) {
        add(
          [
            b.date,
            b.origin,
            b.party,
            billNames[b.type],
            b.due,
            b.amount,
            b.adjusted,
            b.paid,
            b.left,
            b.status,
            b.days + ' hari'
          ],
          b.docId
        )
      }
  } else if (type === 'journal' || type === 'ledger') {
    const filter = input.account ? { account: input.account } : {}
    const running = totals(db, '1900-01-01', until)
    const period = totals(db, from, until)
    for (const key in period) running[key] = (running[key] || 0) - period[key]
    layout(
      [
        'Tanggal',
        'Jurnal',
        'Referensi',
        'Akun',
        'Uraian',
        'Debit',
        'Kredit',
        ...(type === 'ledger' ? ['Saldo D−K'] : [])
      ],
      [5, 6, 7]
    )
    if (type === 'ledger' && input.account && !q)
      add([
        from,
        '',
        '',
        input.account + ' · ' + names[input.account],
        'Saldo awal',
        null,
        null,
        running[input.account] || 0
      ])
    for (const l of db.list('ledger', filter, { from, until }).sort((a, b) => a.date.localeCompare(b.date))) {
      running[l.account] = (running[l.account] || 0) + l.debit - l.credit
      if (matches([l.journalNo, l.no, l.memo, l.account, names[l.account], l.label])) {
        add(
          [
            l.date,
            l.journalNo,
            l.no,
            l.account + ' · ' + names[l.account],
            l.memo || l.label,
            l.debit,
            l.credit,
            ...(type === 'ledger' ? [running[l.account]] : [])
          ],
          l.docId
        )
      }
    }
    if (type === 'ledger' && input.account && !q)
      add([
        until,
        '',
        '',
        input.account + ' · ' + names[input.account],
        'Saldo akhir',
        null,
        null,
        running[input.account] || 0
      ])
  } else if (type === 'waste') {
    layout(
      ['Tanggal', 'Referensi', 'Pekerjaan', 'Bahan', 'Jumlah', 'Penyebab', 'Pembebanan', 'Nilai'],
      [7],
      [4]
    )
    for (const e of db.list('events', { kind: 'waste' }, { from, until })) {
      if (e.reversedBy && db.get('events', e.reversedBy).date <= until) continue
      const w = e.details.waste
      const item = db.get('items', w.itemId)
      if (itemOK({ ...w, category: item.category }) && matches([e.docNo, item.name, e.reason])) {
        add(
          [
            e.date,
            e.no,
            e.docNo,
            item.name,
            units(w.q),
            e.reason,
            w.production ? 'Produksi' : 'Kerugian',
            w.amount
          ],
          e.docId
        )
      }
    }
  } else if (['sales', 'best', 'purchases'].includes(type)) {
    tradeReport(db, input, { layout, add, matches, itemOK })
  } else if (type === 'age') {
    layout(
      [
        'Tanggal',
        'Referensi',
        'Pihak',
        'Jenis',
        'Jatuh tempo',
        'Belum lewat',
        '1–30 hari',
        '31–60 hari',
        '61–90 hari',
        '> 90 hari',
        'Sisa'
      ],
      [5, 6, 7, 8, 9, 10]
    )
    for (const b of billsAt(db, until)) {
      if (
        !b.left ||
        !matches([b.origin, b.no, b.party, b.phone]) ||
        (input.status && b.status !== input.status)
      )
        continue
      const buckets = [0, 0, 0, 0, 0]
      buckets[b.days === 0 ? 0 : b.days <= 30 ? 1 : b.days <= 60 ? 2 : b.days <= 90 ? 3 : 4] = b.left
      add([b.date, b.origin, b.party, billNames[b.type], b.due, ...buckets, b.left], b.docId)
    }
  } else {
    if (type === 'jobs')
      layout(
        ['Nomor', 'Nama', 'Status', 'Pendapatan', 'Biaya tercatat', 'Laba kotor', 'Keterangan'],
        [3, 4, 5]
      )
    if (type === 'outsource')
      layout(['Pesanan', 'Vendor', 'Tahap', 'Tenggat', 'Biaya', 'Ongkir', 'Dibayar'], [4, 5, 6])
    if (type === 'design')
      layout(
        [
          'Pesanan',
          'Pekerjaan',
          'Pihak',
          'Jenis',
          'Tahap',
          'Tenggat',
          'Revisi',
          'Batas',
          'Biaya tambahan',
          'Biaya langsung'
        ],
        [8, 9],
        [6, 7]
      )
    const orders = db.orderSnapshots ? db.orderSnapshots(until) : docsAt(db, until, 'order')
    for (const d of orders) {
      if (d.lastDate < from || (input.status && ![d.stage, paymentState(d)].includes(input.status))) continue
      const base = [d.no, d.party, d.phone, d.title]
      if (type === 'outsource') {
        for (const v of d.vendors)
          if (matches([...base, v.party]))
            add(
              [
                d.no,
                v.party,
                stageNames[v.stage],
                v.deadline,
                v.fee,
                v.freight,
                d.costs.find(c => c.vendorId === v.id)?.paid || 0
              ],
              d.id
            )
      } else if (type === 'design') {
        if (!d.designType && !d.revisions.length && !d.lines.some(l => l.kind === 'service')) continue
        if (matches([...base, d.designType, d.brief]))
          add(
            [
              d.no,
              d.title || d.lines.find(l => l.kind === 'service')?.name || '',
              d.party,
              d.designType,
              stageNames[d.stage],
              d.deadline,
              d.revisions.length,
              d.revisionLimit || '—',
              d.extraSales,
              sum(
                d.costs.filter(c => c.type === 'Desain'),
                c => c.amount
              )
            ],
            d.id
          )
      } else if (matches(base)) {
        const done = d.stage === 'delivered'
        const sales = done ? d.total - d.returns : 0
        const cost = done ? sum(d.lines, l => l.cogs - (l.returnCost || 0)) : d.cancelCost || d.wip
        const incomplete = d.lines.some(l => l.kind !== 'goods' && !l.cogs)
        add(
          [
            d.no,
            d.title || d.party,
            stageNames[d.stage],
            sales,
            cost,
            done ? sales - cost : null,
            d.stage === 'cancelled'
              ? 'Dibatalkan'
              : !done
                ? 'Biaya sementara'
                : incomplete
                  ? 'Periksa biaya langsung'
                  : 'Sesuai biaya tercatat'
          ],
          d.id
        )
      }
    }
  }
  return result
}
