import { today } from '../domain/numbers.mjs'
import type { Range } from './model'

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
export const rp = (n: number = 0) => (n < 0 ? '−' : '') + 'Rp' + numberFormat.format(Math.abs(n))
export const number = (n: number) => numberFormat.format(n)
export const signed = (n: number) => (n > 0 ? '+' + rp(n) : rp(n))
export const fullDate = (s: string) =>
  s
    ? new Date(s + 'T12:00:00').toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })
    : '—'
export const shortDate = (s: string) =>
  s
    ? new Date(s + 'T12:00:00').toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    : '—'
export const miniDate = (s: string) =>
  s ? new Date(s + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '—'
export const stamp = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : 'Belum pernah'
export const bytes = (n: number) =>
  n > 1024 ** 2 ? (n / 1024 ** 2).toFixed(1).replace('.', ',') + ' MB' : Math.ceil(n / 1024) + ' KB'
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(s => s[0])
    .join('')
    .toUpperCase()
export const findText = (query: string, ...parts: (string | undefined)[]) =>
  parts.join(' ').toLowerCase().includes(query.trim().toLowerCase())
export function addDays(n: number, base = today()) {
  const date = new Date(base + 'T12:00:00')
  date.setDate(date.getDate() + n)
  return today(date)
}
export const periods = [
  'Hari ini',
  'Kemarin',
  'Minggu ini',
  'Bulan ini',
  'Bulan lalu',
  'Tahun ini',
  'Tanggal khusus'
]
export function period(key = 'Bulan ini'): Range {
  const d = new Date(),
    y = d.getFullYear(),
    m = d.getMonth()
  const until = today(d)
  if (key === 'Kemarin') return { from: addDays(-1), until: addDays(-1) }
  if (key === 'Minggu ini') return { from: addDays(-((d.getDay() + 6) % 7)), until }
  if (key === 'Tahun ini') return { from: y + '-01-01', until }
  if (key === 'Bulan lalu') return { from: today(new Date(y, m - 1, 1)), until: today(new Date(y, m, 0)) }
  if (key === 'Bulan ini') return { from: today(new Date(y, m, 1)), until }
  return { from: until, until }
}
export const titleFor = (obj: object, key: string) =>
  Object.hasOwn(obj, key) ? (obj as Record<string, string>)[key] : key
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : 'Terjadi kesalahan. Silakan coba lagi.'
export const current = () => today()
export function compact(n: number) {
  const m = Math.abs(n)
  const [div, suffix] = m >= 1e9 ? [1e9, ' M'] : m >= 1e6 ? [1e6, ' jt'] : m >= 1e3 ? [1e3, ' rb'] : [1, '']
  return (n / div).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + suffix
}
