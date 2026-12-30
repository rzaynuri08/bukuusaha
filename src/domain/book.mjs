import { createHash, randomUUID } from 'node:crypto'
import { check, day, today, choice, str, rows, money } from './numbers.mjs'
import { product, stockTypes } from './pricing.mjs'
import { accounts } from './accounts.mjs'
import { Posting, balance } from './posting.mjs'
import { opening, finance, pay, adjustment } from './finance.mjs'
import { purchase, shipment, receipt, advance, cancelPurchase, purchaseReturn } from './purchase.mjs'
import { consume, sale, deliver, cancelOrder, saleReturn, openStages } from './sales.mjs'
import { stage, revision, vendor, vendorStage, cost, waste, count } from './production.mjs'
import { reverse } from './reverse.mjs'

const actions = {
  opening,
  sale,
  order: sale,
  purchase,
  shipment,
  receipt,
  advance,
  consume,
  stage,
  deliver,
  pay,
  cost,
  vendor,
  vendorStage,
  cancelOrder,
  cancelPurchase,
  saleReturn,
  purchaseReturn,
  income: finance,
  expense: finance,
  capital: finance,
  draw: finance,
  transfer: finance,
  manualBill: finance,
  adjust: adjustment,
  count,
  reverse,
  revision,
  waste
}
const uuid = randomUUID
export const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

function profileInfo(data) {
  return {
    name: str(data.name, 'Nama usaha', true, 140),
    owner: str(data.owner, 'Pemilik', false, 130),
    address: str(data.address, 'Alamat', false, 600),
    phone: str(data.phone, 'Telepon', false, 50)
  }
}

function init(db, data, uid) {
  check(!db.get('settings', 'profile'), 'Usaha sudah dibuat.')
  const profile = {
    id: 'profile',
    uid: uid(),
    start: day(data.start, 'Tanggal awal'),
    lock: '',
    opening: '',
    ...profileInfo(data)
  }
  check(profile.start <= today(), 'Tanggal awal tidak boleh di masa mendatang.', 'start')
  db.put('settings', profile)
  const cash = { 1101: 'cash', 1102: 'bank', 1103: 'wallet' }
  for (const [id, name] of Object.entries(accounts)) {
    db.put('accounts', { id, name, cash: cash[id] || '', active: true })
    if (id.startsWith('42') || id.startsWith('61')) {
      db.put('categories', { id, name, type: id.startsWith('42') ? 'income' : 'expense', account: id })
    }
  }
  if (data.starter === true) {
    const add = attrs => saveItem(db, attrs, uid).after
    const hvs = add({
      code: 'BHN-01',
      name: 'HVS A4',
      category: 'Kertas',
      kind: 'material',
      unit: 'lembar',
      min: 50,
      pack: 'rim',
      factor: 500,
      cost: 150
    })
    add({ code: 'BHN-02', name: 'Tinta printer', category: 'Bahan habis pakai', kind: 'ink', unit: 'botol' })
    for (const [code, name, rate, ink] of [
      ['PR-01', 'Print hitam putih', 500, ''],
      ['PR-02', 'Print warna', 2000, 300]
    ]) {
      add({
        code,
        name,
        rate,
        ink,
        category: 'Cetak dokumen',
        kind: 'print',
        unit: 'lembar',
        parts: [{ itemId: hvs.id, qty: 1 }]
      })
    }
    add({
      code: 'BN-01',
      name: 'Banner',
      category: 'Cetak besar',
      kind: 'print',
      unit: 'pcs',
      method: 'm2',
      rate: 25000
    })
    add({
      code: 'DS-01',
      name: 'Jasa desain',
      category: 'Desain',
      kind: 'service',
      unit: 'desain',
      rate: 50000
    })
    add({ code: 'BR-01', name: 'Amplop', category: 'ATK', kind: 'goods', unit: 'pcs', rate: 1500 })
    add({
      code: 'MK-01',
      name: 'Cetak vendor',
      category: 'Maklon',
      kind: 'vendor',
      unit: 'proyek',
      method: 'manual'
    })
  }
  return { after: profile, target: 'profile' }
}

function saveItem(db, data, uid) {
  const before = data.id ? db.get('items', data.id) : null
  check(!data.id || before, 'Item tidak ditemukan.')
  const after = { id: before?.id || uid(), ...product(data, before, id => db.get('items', id)) }
  for (const key of ['code', 'barcode']) {
    if (!after[key]) continue
    check(
      !db.list('items', { [key]: after[key] }).some(x => x.id !== after.id),
      (key === 'code' ? 'Kode' : 'Barcode') + ' telah dipakai.',
      key
    )
  }
  if (before && (before.kind !== after.kind || before.unit !== after.unit)) {
    const current = balance(db, before.id)
    check(current.qty === 0, 'Habiskan atau sesuaikan saldo stok sebelum mengubah jenis atau satuan.')
    const open = [...openStages, 'ordered', 'shipping', 'partial'].some(stage =>
      db
        .list('docs', { stage })
        .some(d => d.lines.some(l => l.itemId === before.id || l.materials.some(m => m.itemId === before.id)))
    )
    check(
      !open && !db.list('items').some(l => l.parts.some(p => p.itemId === before.id)),
      'Item masih dipakai oleh komposisi atau dokumen terbuka.'
    )
  }
  if (before?.active && !after.active) {
    check(
      !db.list('items').some(l => l.active && l.parts.some(p => p.itemId === before.id)),
      'Bahan masih dipakai komposisi aktif.'
    )
  }
  db.put('items', after)
  return { before, after, target: after.id }
}

// Drafts may contain incomplete prices and quantities. Guard their shape now
// and apply all posting rules when the operator actually confirms them.
function draftPayload(db, payload, uid) {
  check(payload && typeof payload === 'object' && !Array.isArray(payload), 'Isi draf tidak valid.')
  const values = payload.values || {}
  const validText = x => typeof x === 'string' && x.length <= 4000
  check(
    typeof values === 'object' && !Array.isArray(values) && Object.values(values).every(validText),
    'Nilai isian draf tidak sesuai.'
  )
  const payments =
    payload.payments === undefined
      ? undefined
      : rows(payload.payments, 1, 30).map(row => {
          check(validText(row.account) && validText(row.amount), 'Periksa akun dan nominal pembayaran draf.')
          return { account: row.account, amount: row.amount }
        })
  const lines = rows(payload.rows).map(line => {
    check(db.get('items', line.itemId), 'Item draf tidak tersedia.')
    const r = { key: uid(), itemId: line.itemId }
    for (const key of [
      'rate',
      'qty',
      'length',
      'width',
      'factor',
      'rollWidth',
      'discount',
      'extra',
      'note'
    ]) {
      const v = line[key] ?? ''
      check(validText(v), 'Periksa isian item dalam draf.')
      r[key] = v
    }
    r.pack = line.pack === true
    r.toArea = line.toArea === true
    r.discountMode = choice(line.discountMode || 'amount', ['amount', 'percent'])
    if (line.actual !== undefined)
      r.actual = rows(line.actual).map(m => {
        check(
          Number.isInteger(m.index) && validText(m.itemId) && validText(m.qty),
          'Rincian bahan draf tidak sesuai.'
        )
        return { index: m.index, itemId: m.itemId, qty: m.qty }
      })
    return r
  })
  return { values, rows: lines, payments }
}

function admin(db, action, data, profile, uid) {
  const before = profile && { ...profile }
  switch (action) {
    case 'init':
      return init(db, data, uid)
    case 'profile': {
      const after = { ...profile, ...profileInfo(data) }
      db.put('settings', after)
      return { before, after, target: 'profile' }
    }
    case 'lock': {
      const date = day(data.until)
      check(date >= profile.start && date <= today() && date > profile.lock, 'Periksa tanggal akhir periode.')
      const after = { ...profile, lock: date }
      db.put('settings', after)
      return { before, after, target: 'profile' }
    }
    case 'item':
      return saveItem(db, data, uid)
    case 'importItems': {
      const items = rows(data.items, 1, 10000)
      const ordered = [
        ...items.filter(x => x.kind === 'material'),
        ...items.filter(x => x.kind !== 'material')
      ]
      const changes = ordered.map(row => {
        check(!row.id, 'Impor hanya untuk item baru.')
        const parts = rows(row.parts || [], 0, 80).map(p => {
          if (!p.code) return p
          const code = str(p.code, 'Kode bahan', true, 64).toUpperCase()
          const source = db.list('items', { code })[0]
          check(source?.kind === 'material', 'Kode bahan tidak ditemukan. ' + code)
          return { ...p, itemId: source.id }
        })
        return saveItem(db, { ...row, parts }, uid).after
      })
      return { target: 'catalog', after: changes }
    }
    case 'account': {
      const old = data.id ? db.get('accounts', data.id) : null
      check(!data.id || old?.cash, 'Akun tidak tersedia.')
      const id = old?.id || '11' + String(3 + db.next('cash-account')).padStart(2, '0')
      const after = {
        id,
        name: str(data.name, 'Nama akun', true, 80),
        cash: choice(data.cash, ['cash', 'bank', 'wallet']),
        active: data.active !== false
      }
      check(
        !db.list('accounts').some(a => a.id !== id && a.name.toLowerCase() === after.name.toLowerCase()),
        'Nama akun sudah dipakai.'
      )
      check(
        after.active || db.list('accounts').some(a => a.id !== id && a.cash && a.active),
        'Sisakan setidaknya satu akun pembayaran.'
      )
      db.put('accounts', after)
      return { before: old, after, target: id }
    }
    case 'category': {
      const type = choice(data.type, ['income', 'expense'])
      const acc = db.get('accounts', data.account)
      check(acc?.id.startsWith(type === 'income' ? '42' : '61'), 'Periksa pemetaan akun.')
      const after = { id: uid(), name: str(data.name, 'Kategori', true, 80), account: acc.id, type }
      check(
        !db
          .list('categories')
          .some(x => x.name.toLowerCase() === after.name.toLowerCase() && x.type === type),
        'Kategori sudah ada.'
      )
      db.put('categories', after)
      return { after, target: after.id }
    }
    case 'draft': {
      const old = data.id ? db.get('drafts', data.id) : null
      check(!data.id || old, 'Draf tidak tersedia lagi.')
      const type = choice(data.type, ['order', 'sale', 'purchase'])
      check(!old || old.type === type, 'Jenis draf tidak sesuai.')
      const replaces = old?.replaces ?? str(data.replaces, 'Dokumen asal', false, 80)
      if (replaces) {
        const original = db.get('docs', replaces)
        check(
          original?.type === type && original.stage === 'reversed',
          'Dokumen asal tidak sesuai dengan jenis draf.'
        )
      }
      const after = {
        id: old?.id || uid(),
        type,
        date: today(),
        replaces,
        payload: draftPayload(db, data.payload, uid)
      }
      db.put('drafts', after)
      return { target: after.id }
    }
    case 'dropDraft': {
      check(db.get('drafts', data.id), 'Draf tidak ditemukan.')
      db.drop('drafts', data.id)
      return { target: data.id }
    }
    case 'countDraft': {
      const old = data.id ? db.get('drafts', data.id) : null
      check(!data.id || old?.type === 'count', 'Draf tidak ditemukan.')
      const seen = new Set()
      const lines = rows(data.lines, 1, 20000).map((row, index) => {
        const item = db.get('items', row.itemId)
        check(
          item && stockTypes.includes(item.kind) && !seen.has(item.id),
          'Pilih setiap item stok satu kali.'
        )
        seen.add(item.id)
        const was = old?.lines[index]
        check(!old || was?.itemId === item.id, 'Item perhitungan tidak boleh berubah.')
        const current = balance(db, item.id)
        const fresh = !was || data.refresh === true
        return {
          itemId: item.id,
          lastId: fresh ? current.last?.id || '' : was.lastId,
          system: fresh ? current.qty : was.system,
          physical: row.physical ?? '',
          value: row.value ?? '',
          reason: str(row.reason)
        }
      })
      check(!old || old.lines.length === lines.length, 'Jumlah baris draf berubah.')
      const replaces = old?.replaces || str(data.replaces, 'Opname asal', false, 80)
      if (replaces) {
        const original = db.get('docs', replaces)
        check(
          original?.type === 'count' && original.stage === 'reversed',
          'Opname asal tidak tersedia untuk diganti.'
        )
      }
      const after = { id: old?.id || uid(), type: 'count', date: today(), lines, replaces }
      db.put('drafts', after)
      return { target: after.id }
    }
    default:
      check(false, 'Perintah tidak terdaftar.')
  }
}

// One immutable command id per user intent, including all retries. Only return
// its receipt after side effects and the audit record have committed together.
export function submit(db, command, makeId = uuid, clock = () => new Date().toISOString()) {
  check(
    command &&
      typeof command.id === 'string' &&
      uuidPattern.test(command.id) &&
      typeof command.action === 'string' &&
      command.data &&
      typeof command.data === 'object' &&
      !Array.isArray(command.data),
    'Permintaan tidak valid.'
  )
  const { id, action, data } = command
  const signature = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return db.transaction(() => {
    const recorded = db.get('audit', id)
    if (recorded) {
      check(
        recorded.action === action && (!recorded.signature || recorded.signature === signature),
        'Nomor permintaan sudah dipakai.'
      )
      return recorded.result
    }
    const profile = db.get('settings', 'profile')
    check(profile || action === 'init', 'Buat atau pulihkan pembukuan dahulu.')
    const at = clock()
    let result, log
    if (Object.hasOwn(actions, action)) {
      const t = new Posting(db, command, profile, makeId, at)
      const draft = data.draftId ? db.get('drafts', data.draftId) : null
      if (data.draftId) {
        check(draft && draft.type === action, 'Draf sudah diproses atau tidak sesuai.')
        check(!data.replaces || data.replaces === draft.replaces, 'Referensi draf pengganti berubah.')
      }
      actions[action](t, data)
      const replaces = action === 'opening' ? profile.previousOpening : draft ? draft.replaces : data.replaces
      if (replaces) {
        const former = db.get('docs', replaces)
        check(
          !t.before && former?.stage === 'reversed' && former.type === action,
          'Dokumen pengganti tidak sesuai.'
        )
        const key = 'replace:' + former.id
        const old = db.get('settings', key)
        check(!old || db.get('docs', old.docId)?.stage === 'reversed', 'Pengganti aktif sudah ada.')
        t.doc.replaces = former.no
        t.doc.replacesId = former.id
        db.put('settings', { id: key, docId: t.doc.id })
        if (action === 'opening') {
          profile.previousOpening = ''
          db.put('settings', profile)
        }
      }
      result = t.finish()
      if (data.draftId) db.drop('drafts', data.draftId)
      log = { target: result.docId, date: t.date, no: t.no, reason: t.reason }
    } else {
      log = admin(db, action, data, profile, makeId)
      result = { id, target: log.target }
    }
    db.put('audit', { id, action, at, date: today(), ...log, signature, result })
    return result
  })
}
