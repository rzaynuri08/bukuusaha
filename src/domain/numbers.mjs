// Input at the IPC boundary is a decimal string. Internal quantities are in
// ten-thousandths of the base unit. Posted amounts are whole rupiah.
export const Q = 10000
const LIMIT = 9000000000000000

export function check(ok, message, field = '') {
  if (!ok) throw Object.assign(new Error(message), { field, userError: true })
}

export function safe(value, label = 'Nilai') {
  const n = Number(value)
  check(Number.isSafeInteger(n) && Math.abs(n) <= LIMIT, label + ' di luar batas.')
  return n || 0
}

export function sum(list, get = x => x) {
  return safe(list.reduce((a, x, i) => a + BigInt(safe(get(x, i))), 0n))
}

// Round half up on magnitudes, retaining the sign for reversals.
export function share(amount, part, total) {
  check(total > 0, 'Pembagi harus positif.')
  const n = BigInt(safe(amount)) * BigInt(safe(part))
  const d = BigInt(safe(total))
  return safe((n < 0n ? -1n : 1n) * (((n < 0n ? -n : n) + d / 2n) / d))
}

export function money(value, field = 'amount', positive = false) {
  const s = String(value ?? '').trim() || '0'
  check(/^\d{1,16}$/.test(s), 'Masukkan rupiah bulat tanpa tanda atau pemisah ribuan.', field)
  const n = safe(s)
  check(!positive || n > 0, 'Nominal harus lebih dari nol.', field)
  return n || 0
}

export function quantity(value, field = 'qty', allowZero = false) {
  const s =
    String(value ?? '')
      .trim()
      .replace(',', '.') || '0'
  check(/^\d{1,12}(?:\.\d{1,4})?$/.test(s), 'Gunakan angka positif dengan maksimal 4 angka desimal.', field)
  const [whole, fraction = ''] = s.split('.')
  const q = safe(BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0')))
  check(allowZero || q > 0, 'Jumlah atau ukuran harus lebih dari nol.', field)
  return q
}

export function units(q) {
  return (
    (q < 0 ? '-' : '') +
    Math.trunc(Math.abs(q) / Q) +
    (q % Q
      ? ',' +
        String(Math.abs(q) % Q)
          .padStart(4, '0')
          .replace(/0+$/, '')
      : '')
  )
}

export function price(amount, q) {
  return share(amount, q, Q)
}

// Allocate cumulative shares so the last receipt consumes any rounding residue.
export function portion(total, previousQ, addQ, allQ) {
  check(previousQ >= 0 && addQ >= 0 && previousQ + addQ <= allQ, 'Jumlah melebihi sisa yang tersedia.', 'qty')
  return share(total, safe(previousQ + addQ), allQ) - share(total, previousQ, allQ)
}

export function allocate(amount, weights) {
  const total = sum(weights)
  check(amount >= 0 && weights.every(w => w >= 0), 'Nilai pembagian tidak valid.')
  if (!amount) return weights.map(() => 0)
  check(total > 0, 'Tambahkan nilai dasar untuk pembagian biaya.')
  let previous = 0
  return weights.map(w => {
    const n = portion(amount, previous, w, total)
    previous += w
    return n
  })
}

export function str(v, label = 'Keterangan', required = false, max = 500) {
  check(v == null || typeof v === 'string', label + ' harus berupa teks.')
  const s = String(v ?? '').trim()
  check(!required || s, label + ' wajib diisi.', label)
  check(
    s.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),
    label + ' terlalu panjang atau berisi karakter tidak valid.',
    label
  )
  return s
}

export function choice(v, values, label = 'Pilihan') {
  check(values.includes(v), label + ' tidak valid.', label)
  return v
}

export function rows(value, min = 0, max = 500) {
  check(
    Array.isArray(value) &&
      value.length >= min &&
      value.length <= max &&
      value.every(x => x && typeof x === 'object' && !Array.isArray(x)),
    'Periksa rincian, diperlukan ' + min + ' sampai ' + max + ' baris.'
  )
  return value
}

export function day(value, label = 'Tanggal') {
  check(
    typeof value === 'string' &&
      /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    label + ' tidak valid.',
    label
  )
  return value
}

export function today(t = new Date()) {
  return [
    t.getFullYear(),
    String(t.getMonth() + 1).padStart(2, '0'),
    String(t.getDate()).padStart(2, '0')
  ].join('-')
}
