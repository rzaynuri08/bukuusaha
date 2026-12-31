import { useEffect, useRef, useState } from 'react'
import type { InputHTMLAttributes, ReactNode, ButtonHTMLAttributes, SelectHTMLAttributes } from 'react'
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Inbox,
  LoaderCircle,
  Search,
  X,
  ArrowLeft,
  FileDown,
  Printer
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { stageNames } from '../domain/accounts.mjs'
import { paymentState } from '../domain/reports.mjs'
import type { Bag, Doc, Range } from './model'
import { period, periods, titleFor } from './format'
import { useBook, unwrap, useTask } from './hooks'

export function Button({
  icon: Icon,
  kind = 'secondary',
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'plain' | 'soft'
}) {
  return (
    <button type="button" {...rest} className={'btn ' + kind + ' ' + className}>
      {Icon && <Icon size={17} aria-hidden />}
      {children}
    </button>
  )
}
export function IconButton({
  label,
  icon: Icon,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={'icon-btn ' + (rest.className || '')}
    >
      <Icon size={18} aria-hidden />
    </button>
  )
}
export function Field({
  label,
  hint,
  error,
  children,
  className = ''
}: {
  label: string
  hint?: string
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={'field ' + className + (error ? ' bad' : '')}>
      <span>{label}</span>
      {children}
      {error ? <small className="red">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  )
}
type Base = { label: string; hint?: string; error?: string; wrap?: string; onValue?: (value: string) => void }
export function Input({
  label,
  hint,
  error,
  wrap,
  onValue,
  ...rest
}: Base & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error} className={wrap}>
      <input
        aria-label={label}
        autoComplete="off"
        {...rest}
        aria-invalid={!!error}
        onChange={onValue ? e => onValue(e.target.value) : rest.onChange}
      />
    </Field>
  )
}
export function Amount({
  label,
  hint,
  error,
  wrap,
  onValue,
  ...rest
}: Base & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} error={error} hint={hint} className={wrap}>
      <span className="field-prefix">
        <span>Rp</span>
        <input
          autoComplete="off"
          inputMode="numeric"
          aria-label={label}
          placeholder="0"
          {...rest}
          aria-invalid={!!error}
          onChange={
            onValue ? e => onValue(e.target.value.replace(/\.(?=\d{3}(?:\.|$))/g, '')) : rest.onChange
          }
        />
      </span>
    </Field>
  )
}
export function Select({
  label,
  hint,
  error,
  wrap,
  onValue,
  children,
  ...rest
}: Base & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} hint={hint} error={error} className={wrap}>
      <select
        aria-label={label}
        {...rest}
        aria-invalid={!!error}
        onChange={onValue ? e => onValue(e.target.value) : rest.onChange}
      >
        {children}
      </select>
    </Field>
  )
}
export function CashSelect({
  value,
  onValue,
  label = 'Akun pembayaran',
  except,
  error,
  name = 'account'
}: {
  value: string
  onValue: (id: string) => void
  label?: string
  except?: string
  error?: string
  name?: string
}) {
  const { state } = useBook()
  return (
    <Select label={label} name={name} value={value} onValue={onValue} error={error}>
      <option value="" disabled>
        Pilih akun
      </option>
      {state.accounts
        .filter(a => a.cash && a.active && a.id !== except)
        .map(a => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
    </Select>
  )
}
export function Area({
  label,
  value,
  onValue,
  placeholder,
  name,
  rows = 3,
  hint
}: {
  label: string
  value: string
  onValue: (s: string) => void
  placeholder?: string
  name?: string
  rows?: number
  hint?: string
}) {
  return (
    <Field label={label} hint={hint}>
      <textarea
        rows={rows}
        name={name}
        aria-label={label}
        value={value}
        onChange={e => onValue(e.target.value)}
        placeholder={placeholder}
      />
    </Field>
  )
}
export function Toggle({
  checked,
  onValue,
  label,
  hint,
  disabled
}: {
  checked: boolean
  onValue: (s: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={e => onValue(e.target.checked)}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  )
}
export function SearchBox({
  value,
  set,
  placeholder = 'Cari…',
  auto = false
}: {
  value: string
  set: (value: string) => void
  placeholder?: string
  auto?: boolean
}) {
  return (
    <div className="search">
      <Search size={16} aria-hidden />
      <input
        value={value}
        autoFocus={auto}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={e => set(e.target.value)}
      />
      {value && <IconButton label="Bersihkan pencarian" icon={X} onClick={() => set('')} />}
    </div>
  )
}
export function Period({
  value,
  set,
  initial = 'Bulan ini'
}: {
  value: Range
  set: (p: Range) => void
  initial?: string
}) {
  const [key, select] = useState(initial)
  return (
    <div className="period">
      <label className="period-key">
        <CalendarDays size={16} />
        <select
          aria-label="Periode"
          value={key}
          onChange={e => {
            const periodKey = e.target.value
            select(periodKey)
            if (periodKey !== 'Tanggal khusus') set(period(periodKey))
          }}
        >
          {periods.map(p => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      {key === 'Tanggal khusus' && (
        <>
          <input
            type="date"
            aria-label="Dari"
            value={value.from}
            onChange={e => set({ ...value, from: e.target.value })}
          />
          <span>–</span>
          <input
            aria-label="Sampai"
            type="date"
            value={value.until}
            onChange={e => set({ ...value, until: e.target.value })}
          />
        </>
      )}
    </div>
  )
}
export function Title({
  name,
  subtitle,
  children
}: {
  name: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{name}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="action-row">{children}</div>
    </div>
  )
}
export function Card({
  title,
  action,
  children,
  className = '',
  sub
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  sub?: string
}) {
  return (
    <section className={'card ' + className}>
      {(title || action) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {sub && <small>{sub}</small>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Notice({
  children,
  tone = 'info'
}: {
  children?: ReactNode
  tone?: 'info' | 'bad' | 'warn' | 'good'
}) {
  if (!children) return null
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={'notice ' + tone}>
      {tone === 'good' ? <Check size={17} /> : <AlertCircle size={17} />}
      <div>{children}</div>
    </div>
  )
}
export function Empty({
  icon: Icon = Inbox,
  title = 'Belum ada data',
  text,
  action,
  small = false
}: {
  icon?: LucideIcon
  title?: string
  text?: string
  action?: ReactNode
  small?: boolean
}) {
  return (
    <div className={'empty ' + (small ? 'small' : '')}>
      <span>
        <Icon size={small ? 20 : 25} />
      </span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action}
    </div>
  )
}
export function Loading({ error }: { error?: string }) {
  return error ? (
    <Notice tone="bad">{error}</Notice>
  ) : (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={20} />
      Memuat…
    </div>
  )
}
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: string }) {
  return <span className={'badge ' + tone}>{children}</span>
}
export function Stage({ stage }: { stage: string }) {
  return (
    <Badge
      tone={
        ['ready', 'delivered', 'received', 'approved', 'confirmed'].includes(stage)
          ? 'green'
          : ['cancelled', 'reversed', 'closed'].includes(stage)
            ? 'red'
            : ['new', 'ordered'].includes(stage)
              ? 'neutral'
              : 'blue'
      }
    >
      {titleFor(stageNames, stage)}
    </Badge>
  )
}
export function Paid({ doc }: { doc: Doc }) {
  const name = paymentState(doc)
  return (
    <Badge tone={name === 'Lunas' ? 'green' : name === 'Belum dibayar' ? 'orange' : 'neutral'}>{name}</Badge>
  )
}
export function LinkDoc({ id, children }: { id?: string; children: ReactNode }) {
  const { detail } = useBook()
  return id ? (
    <button type="button" className="doc-link" onClick={() => detail(id)}>
      {children}
    </button>
  ) : (
    <>{children}</>
  )
}
export function Table({
  heads,
  nums = [],
  children,
  empty = false,
  emptyText,
  emptyTitle,
  action,
  className = ''
}: {
  heads: string[]
  nums?: number[]
  children?: ReactNode
  empty?: boolean
  emptyText?: string
  emptyTitle?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={'table-box ' + className}>
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th className={nums.includes(i) ? 'num' : ''} key={i}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <Empty title={emptyTitle} text={emptyText} action={action} />}
    </div>
  )
}
export function Pager({
  offset,
  set,
  more,
  size = 50
}: {
  offset: number
  set: (n: number) => void
  more: boolean
  size?: number
}) {
  if (!more && !offset) return null
  return (
    <div className="pager">
      <Button icon={ChevronLeft} onClick={() => set(Math.max(offset - size, 0))} disabled={!offset}>
        Sebelumnya
      </Button>
      <span>Halaman {1 + Math.floor(offset / size)}</span>
      <Button disabled={!more} onClick={() => set(offset + size)}>
        Berikutnya <ChevronRight size={16} />
      </Button>
    </div>
  )
}
export function Tabs({
  value,
  set,
  list
}: {
  value: string
  set: (s: string) => void
  list: Record<string, string>
}) {
  return (
    <div className="tabs">
      {Object.entries(list).map(([k, v]) => (
        <button
          type="button"
          key={k}
          aria-pressed={value === k}
          className={value === k ? 'active' : ''}
          onClick={() => set(k)}
        >
          {v}
        </button>
      ))}
    </div>
  )
}
export function DialogBox({
  title,
  children,
  footer,
  wide = false,
  sub,
  back = false,
  onClose,
  customClass = ''
}: {
  title: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  sub?: string
  back?: boolean
  onClose?: () => void
  customClass?: string
}) {
  const app = useBook()
  const ref = useRef<HTMLDialogElement>(null)
  const close = onClose || app.close
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const first = dialog.querySelector<HTMLElement>(
      '[data-focus],.dialog-body input:not([disabled]):not([type=checkbox]),.dialog-body select'
    )
    if (first && !first.closest('details:not([open])')) first.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'popup ' + (wide ? 'wide ' : '') + customClass}
      onCancel={e => {
        e.preventDefault()
        if (!app.busy) close()
      }}
    >
      <div className="dialog-head">
        {back && <IconButton label="Kembali" icon={ArrowLeft} onClick={app.back} />}
        <div>
          <h2>{title}</h2>
          {sub && <small>{sub}</small>}
        </div>
        <IconButton icon={X} label="Tutup" disabled={app.busy} onClick={close} />
      </div>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-footer">{footer}</div>}
    </dialog>
  )
}
export function FormButtons({
  text = 'Simpan',
  form = 'edit',
  danger = false,
  extra,
  onCancel,
  disabled
}: {
  text?: string
  form?: string
  danger?: boolean
  extra?: ReactNode
  onCancel?: () => void
  disabled?: boolean
}) {
  const { busy, close } = useBook()
  return (
    <>
      {extra}
      <Button disabled={busy} onClick={onCancel || close}>
        Batal
      </Button>
      <Button
        form={form}
        type="submit"
        kind={danger ? 'danger' : 'primary'}
        disabled={busy || disabled}
        icon={busy ? LoaderCircle : Check}
      >
        {busy ? 'Menyimpan…' : text}
      </Button>
    </>
  )
}
export function Outputs({ options, invoice = false }: { options: Bag; invoice?: boolean }) {
  const [paper, setPaper] = useState(() => {
    const saved = invoice && typeof localStorage !== 'undefined' && localStorage.getItem('invoicePaper')
    return saved === '58mm' || saved === 'A4' ? saved : '80mm'
  })
  const request = invoice ? { ...options, paper } : options
  const task = useTask()
  return (
    <div className="action-row">
      {invoice && (
        <select
          className="invoice-paper"
          aria-label="Ukuran kertas invoice"
          title="Ukuran kertas untuk PDF dan cetak"
          value={paper}
          onChange={event => {
            setPaper(event.target.value)
            localStorage.setItem('invoicePaper', event.target.value)
          }}
        >
          <option value="80mm">Thermal 80 mm</option>
          <option value="58mm">Thermal 58 mm</option>
          <option value="A4">A4</option>
        </select>
      )}
      <Button
        icon={FileDown}
        onClick={() => task(() => unwrap(window.buku.print({ ...request, pdf: true })), 'PDF tersimpan.')}
      >
        PDF
      </Button>
      <Button
        icon={Printer}
        onClick={() => task(() => unwrap(window.buku.print(request)), 'Dokumen dikirim ke printer.')}
      >
        Cetak
      </Button>
    </div>
  )
}
