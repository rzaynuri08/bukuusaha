import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Layers3,
  PackagePlus,
  Plus,
  Printer,
  Save,
  Search,
  ShoppingCart,
  Trash2,
  X,
  Box,
  Palette
} from 'lucide-react'
import { quote, simulate, sellTypes, buyTypes, kinds } from '../domain/pricing.mjs'
import { quantity, units, price, today } from '../domain/numbers.mjs'
import { Input, Amount, Select, Button, Area, IconButton, CashSelect, Toggle, Notice, Empty } from './atoms'
import { addDays, errorText, findText, rp } from './format'
import { useBook, useProblem } from './hooks'
import type { Bag, Doc, Item, Line, Mode, Overlay, Stock } from './model'

export type Material = { itemId: string; qty: string; index: number }
type Payment = { account: string; amount: string }
type Row = {
  key: string
  itemId: string
  rate: string
  qty: string
  length: string
  width: string
  factor: string
  pack: boolean
  toArea: boolean
  rollWidth: string
  discount: string
  discountMode: string
  extra: string
  note: string
  actual?: Material[]
}
type Values = Record<string, string>
interface Calculation {
  gross: number
  total: number
  cut: number
  surcharge: number
  expense: number
  lines: Line[]
}
interface DraftData {
  rows: Row[]
  values: Values
  payments: Payment[]
}

function emptyRow(item: Item, buy: boolean): Row {
  return {
    key: crypto.randomUUID(),
    itemId: item.id,
    qty: '1',
    rate: String(buy ? item.cost : item.rate),
    length: '',
    width: '',
    factor: units(item.factor),
    pack: false,
    toArea: false,
    rollWidth: '',
    discount: '',
    discountMode: 'amount',
    extra: '',
    note: ''
  }
}
export function existingData(d: Doc, items: Item[], replace = false): Bag {
  const rows: Row[] = d.lines.map(l => {
    const item = items.find(p => p.id === l.itemId)!
    return {
      ...emptyRow(item, d.type === 'purchase'),
      qty: units(l.q),
      rate: String(l.rate),
      length: l.length ? units(l.length) : '',
      width: l.width ? units(l.width) : '',
      pack: !!l.pack,
      factor: units(l.factor),
      discount: String(l.cut),
      extra: String(l.extra),
      note: l.note
    }
  })
  return {
    rows,
    values: {
      date: today(),
      title: d.title || '',
      party: d.party,
      phone: d.phone,
      brief: d.brief || '',
      note: d.note,
      surcharge: String(d.surcharge || ''),
      expense: String(d.expense || ''),
      freight: String(d.freight || ''),
      service: String(d.service || '')
    },
    replaces: replace ? d.id : undefined
  }
}

export function MaterialRows({
  items,
  stocks,
  value,
  set,
  index,
  reset
}: {
  items: Item[]
  stocks: Stock[]
  value: Material[]
  set: (v: Material[]) => void
  index: number
  reset?: () => void
}) {
  const sources = items.filter(i => i.kind === 'material' && i.active)
  const change = (n: number, delta: Partial<Material>) =>
    set(value.map((p, i) => (i === n ? { ...p, ...delta } : p)))
  return (
    <div className="material-lines">
      <div className="section-heading">
        <b>Bahan aktual</b>
        <div className="action-row">
          {reset && (
            <Button kind="plain" onClick={reset}>
              Sesuai komposisi
            </Button>
          )}
          <Button
            kind="plain"
            disabled={!sources.length}
            icon={Plus}
            onClick={() => set([...value, { itemId: sources[0].id, qty: '1', index }])}
          >
            Bahan
          </Button>
        </div>
      </div>
      {value.map((row, k) => {
        const s = stocks.find(x => x.id === row.itemId)
        return (
          <div key={k} className="material-row">
            <select
              aria-label={'Bahan ' + (k + 1)}
              value={row.itemId}
              onChange={e => change(k, { itemId: e.target.value })}
            >
              {sources.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              inputMode="decimal"
              aria-label={'Jumlah bahan ' + (k + 1)}
              value={row.qty}
              onChange={e => change(k, { qty: e.target.value })}
            />
            <small>
              {s?.unit} · Sisa {units(s?.qty || 0)}
            </small>
            <IconButton
              label="Hapus bahan"
              icon={Trash2}
              onClick={() => set(value.filter((_, i) => i !== k))}
            />
          </div>
        )
      })}
      {!value.length && (
        <small>
          {sources.length
            ? 'Tidak ada pemakaian. Tambahkan bahan bila digunakan.'
            : 'Buat bahan terukur di katalog untuk mencatat pemakaian.'}
        </small>
      )}
    </div>
  )
}

function ItemSearch({
  buy,
  add,
  inputRef
}: {
  buy: boolean
  add: (i: Item) => void
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const { state } = useBook()
  const [text, set] = useState('')
  const [visible, show] = useState(false)
  const [hover, select] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const matches = useMemo(
    () =>
      state.items
        .filter(
          p =>
            p.active &&
            (buy ? buyTypes : sellTypes).includes(p.kind) &&
            findText(text, p.name, p.code, p.barcode)
        )
        .slice(0, 25),
    [state.items, buy, text]
  )
  function choose(item: Item) {
    add(item)
    set('')
    show(false)
    select(0)
  }
  function down(e: KeyboardEvent<HTMLInputElement>) {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      show(true)
      const next = Math.max(0, Math.min(matches.length - 1, hover + (e.key === 'ArrowDown' ? 1 : -1)))
      select(next)
      box.current?.children[next]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (matches[hover]) choose(matches[hover])
      else show(true)
    } else if (e.key === 'Escape' && visible) {
      e.preventDefault()
      e.stopPropagation()
      show(false)
    }
  }
  return (
    <div
      className="item-search"
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false)
      }}
    >
      <div className="search picker">
        <Search size={18} />
        <input
          ref={inputRef}
          autoComplete="off"
          autoFocus
          role="combobox"
          aria-label="Cari produk"
          aria-expanded={visible}
          aria-controls="item-options"
          aria-activedescendant={visible && matches[hover] ? 'opt-' + hover : undefined}
          placeholder={buy ? 'Cari bahan, tinta, atau barang…' : 'Cari produk, jasa, kode, atau barcode…'}
          value={text}
          onChange={e => {
            set(e.target.value)
            show(true)
            select(0)
          }}
          onClick={() => show(true)}
          onKeyDown={down}
        />
        <kbd>F3</kbd>
      </div>
      {visible && (
        <div id="item-options" ref={box} role="listbox" className="item-options">
          {matches.map((p, i) => (
            <button
              type="button"
              key={p.id}
              id={'opt-' + i}
              role="option"
              aria-selected={hover === i}
              onMouseDown={e => e.preventDefault()}
              onClick={() => choose(p)}
            >
              <span className="soft-icon teal">
                {p.kind === 'service' ? (
                  <Palette size={17} />
                ) : p.kind === 'print' ? (
                  <Printer size={17} />
                ) : (
                  <Box size={17} />
                )}
              </span>
              <span>
                <b>{p.name}</b>
                <small>
                  {p.code} · {kinds[p.kind]}
                </small>
              </span>
              <strong>
                {rp(buy ? p.cost : p.rate)}
                <small>per {p.method === 'm2' ? 'm²' : p.method === 'm' ? 'm' : p.unit}</small>
              </strong>
            </button>
          ))}
          {!matches.length && (
            <Empty small title="Item tidak ditemukan" text="Tambahkan dahulu melalui Produk & jasa." />
          )}
        </div>
      )}
    </div>
  )
}

function Discount({
  amount,
  mode,
  change,
  label = 'Diskon'
}: {
  amount: string
  mode: string
  change: (value: string, mode: string) => void
  label?: string
}) {
  return (
    <div className="discount-field">
      <span className="label">{label}</span>
      <div>
        <input
          name="discount"
          aria-label={label}
          value={amount}
          inputMode="decimal"
          placeholder="0"
          onChange={e => change(e.target.value, mode)}
        />
        <select aria-label={'Jenis ' + label} value={mode} onChange={e => change(amount, e.target.value)}>
          <option value="amount">Rp</option>
          <option value="percent">%</option>
        </select>
      </div>
    </div>
  )
}

export function Editor({ overlay }: { overlay: Overlay }) {
  const { state, close, transact, busy, go } = useBook()
  const mode = overlay.mode as Mode
  const buying = mode === 'purchase',
    order = mode === 'order',
    direct = mode === 'sale'
  const draft = state.drafts.find(d => d.id === overlay.id)
  const init = (draft?.payload || overlay.data || {}) as Partial<DraftData>
  const replaces =
    draft?.replaces || (typeof overlay.data?.replaces === 'string' ? overlay.data.replaces : '')
  const [rows, setRows] = useState<Row[]>(init.rows || [])
  const [values, setValues] = useState<Values>({
    date: today(),
    party: '',
    phone: '',
    due: addDays(7),
    pay: order ? 'none' : 'full',
    discount: '',
    discountMode: 'amount',
    surcharge: '',
    freight: '',
    service: '',
    expense: '',
    note: '',
    receive: 'full',
    source: '',
    store: '',
    tracking: '',
    invoice: '',
    reference: '',
    title: '',
    deadline: '',
    brief: '',
    designType: '',
    revisionLimit: '',
    ...init.values
  })
  const update = (key: string, value: string) => setValues(s => ({ ...s, [key]: value }))
  const defaultAccount = state.accounts.find(a => a.cash && a.active)?.id || ''
  const [payments, setPayments] = useState<Payment[]>(
    init.payments || [{ account: defaultAccount, amount: '' }]
  )
  const [expanded, expand] = useState<string>('')
  const [cancel, askCancel] = useState(false)
  const [changed, setChanged] = useState(false)
  const dirty = !!(changed || rows.length || values.note || values.title || values.party)
  useEffect(() => {
    if (!dirty) return
    void window.buku.editing(true)
    return () => {
      void window.buku.editing(false)
    }
  }, [dirty])
  const [requestId] = useState(crypto.randomUUID())
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { problem, handle, invalid, clear } = useProblem()
  const itemMap = useMemo(() => new Map(state.items.map(i => [i.id, i])), [state.items])
  const balances = useMemo(() => new Map(state.stocks.map(i => [i.id, i])), [state.stocks])
  useEffect(() => {
    const root = ref.current!
    root.showModal()
    inputRef.current?.focus()
    return () => root.close()
  }, [])
  const calculation = useMemo(() => {
    const empty = { gross: 0, total: 0, surcharge: 0, cut: 0, expense: 0, lines: [] as Line[] }
    if (!rows.length) return { quote: empty, error: '', field: '' }
    try {
      const result = quote({ ...values, lines: rows }, (id: string) => itemMap.get(id), buying) as Calculation
      return { quote: result, error: '', field: '' }
    } catch (e) {
      return { quote: empty, error: errorText(e), field: (e as { field?: string }).field || '' }
    }
  }, [values, rows, itemMap, buying])
  const q = calculation.quote
  const materialEstimate = (i: number) =>
    q.lines[i]?.materials.map(m => ({ index: i, itemId: m.itemId, qty: units(m.q) })) || []
  const estimate = useMemo(() => {
    if (buying || !q.lines.length) return null
    try {
      return simulate(
        q.lines.map((l, i) => ({
          ...l,
          materials:
            !order && rows[i].actual
              ? rows[i].actual!.map(m => ({ itemId: m.itemId, q: quantity(m.qty) }))
              : l.materials
        })),
        (id: string) => balances.get(id)
      )
    } catch {
      return null
    }
  }, [rows, q, balances, order, buying])
  const total = q.total + q.expense
  const paid =
    values.pay === 'full'
      ? total
      : values.pay === 'none'
        ? 0
        : payments.reduce((sum, p) => sum + (/^\d+$/.test(p.amount) ? Number(p.amount) : 0), 0)
  const remaining = Math.max(0, total - paid)
  const credit = remaining > 0 && (direct || (buying && values.receive === 'full'))
  function edit(index: number, patch: Partial<Row>) {
    setRows(previous => previous.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    clear()
  }
  function add(item: Item) {
    const row = emptyRow(item, buying)
    setRows(s => [...s, row])
    clear()
    if (!buying && ['m', 'm2'].includes(item.method)) expand(row.key)
    requestAnimationFrame(() => {
      const ctrl = ref.current?.querySelector<HTMLInputElement>('[data-row="' + row.key + '"]')
      ctrl?.focus()
      ctrl?.select()
      ctrl?.scrollIntoView({ block: 'nearest' })
    })
  }
  function field(key: string, label: string, rest: Partial<React.ComponentProps<typeof Input>> = {}) {
    return (
      <Input
        name={key}
        label={label}
        value={values[key]}
        onValue={s => {
          update(key, s)
          clear()
        }}
        error={invalid(key) || invalid(rest.name || label)}
        {...rest}
      />
    )
  }
  const priceField = (key: string, label: string) => (
    <Amount label={label} name={key} value={values[key]} onValue={s => update(key, s)} error={invalid(key)} />
  )
  function payment(index: number, patch: Partial<Payment>) {
    setPayments(prev => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  }
  function leave() {
    if (dirty) askCancel(true)
    else close()
  }
  function saveDraft() {
    void transact(
      'draft',
      { id: overlay.id, type: mode, replaces, payload: { rows, values, payments } },
      { message: 'Draf tersimpan di daftar transaksi.' }
    ).catch(handle)
  }
  function submit() {
    if (busy || cancel) return
    if (!rows.length) {
      handle(Error('Pilih setidaknya satu item.'))
      inputRef.current?.focus()
      return
    }
    if (calculation.error) {
      handle(Object.assign(Error(calculation.error), { field: calculation.field }))
      return
    }
    const parts = rows.flatMap((row, i) => (row.actual ?? materialEstimate(i)).map(p => ({ ...p, index: i })))
    const pay =
      values.pay === 'full'
        ? [{ account: payments[0].account, amount: total }]
        : values.pay === 'none'
          ? []
          : payments
    const data = {
      ...values,
      draftId: overlay.id,
      replaces,
      lines: rows,
      payments: pay,
      paid,
      ...(!order && !buying && !credit ? { party: '', phone: '', due: '' } : {}),
      materials: direct ? parts : undefined,
      receive: values.receive === 'full',
      shipping: values.receive === 'shipping'
    }
    void transact(mode, data, { id: requestId, detail: true }).catch(handle)
  }
  const keydown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (cancel) return
    if (e.key === 'F3') {
      e.preventDefault()
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    if (e.key === 'F8' || (e.ctrlKey && e.key === 'Enter')) {
      e.preventDefault()
      submit()
    }
  }
  const title = buying ? 'Pembelian baru' : order ? 'Pesanan baru' : 'Penjualan langsung'
  const shortage = estimate?.usage.filter(p => p.shortage > 0) || []
  return (
    <dialog
      className="editor"
      ref={ref}
      aria-label={title}
      onCancel={e => {
        e.preventDefault()
        if (!busy) {
          if (cancel) askCancel(false)
          else leave()
        }
      }}
      onKeyDown={keydown}
      onInputCapture={() => setChanged(true)}
    >
      <div className="dialog-head" inert={cancel}>
        <div>
          <h2>{title}</h2>
          <small>
            {replaces
              ? draft
                ? 'Draf pengganti'
                : 'Dokumen pengganti'
              : draft
                ? 'Melanjutkan draf'
                : 'Nomor otomatis saat dikonfirmasi'}
          </small>
        </div>
        <input
          aria-label="Tanggal transaksi"
          name="date"
          type="date"
          min={state.profile.start}
          max={today()}
          value={values.date}
          onChange={e => update('date', e.target.value)}
        />
        <IconButton label="Tutup" icon={X} onClick={leave} disabled={busy} />
      </div>
      <div className="editor-body" inert={cancel}>
        <div className="edit-main">
          <ItemSearch inputRef={inputRef} buy={buying} add={add} />
          <div className="edit-lines-head">
            <span>Item</span>
            <span>Jumlah</span>
            <span>Harga (Rp)</span>
            <span>Subtotal</span>
            <span />
          </div>
          <div className="edit-scroll">
            {!rows.length && (
              <Empty
                icon={buying ? PackagePlus : ShoppingCart}
                title={buying ? 'Belum ada item belanja' : 'Belum ada item'}
                text="Ketik nama atau kode, lalu tekan Enter untuk menambah item."
                action={
                  state.items.some(p => p.active && (buying ? buyTypes : sellTypes).includes(p.kind)) ? (
                    <div className="suggestions">
                      {state.items
                        .filter(p => p.active && (buying ? buyTypes : sellTypes).includes(p.kind))
                        .slice(0, 6)
                        .map(i => (
                          <Button key={i.id} icon={Plus} onClick={() => add(i)}>
                            {i.name}
                          </Button>
                        ))}
                    </div>
                  ) : (
                    <Button onClick={() => go('catalog')}>Buka katalog</Button>
                  )
                }
              />
            )}
            {rows.map((row, index) => {
              const i = itemMap.get(row.itemId)
              if (!i)
                return (
                  <div key={row.key}>
                    <Notice tone="bad">Item tidak tersedia.</Notice>
                    <Button onClick={() => setRows(rows.filter(r => r !== row))}>Hapus</Button>
                  </div>
                )
              const fieldName = 'lines.' + index + '.',
                l = q.lines[index],
                opened = expanded === row.key
              const qtyName = fieldName + 'qty'
              const dimension = !buying && ['m', 'm2'].includes(i.method)
              const actual = row.actual ?? materialEstimate(index)
              const isError = calculation.field.startsWith(fieldName)
              return (
                <div className={'edit-line ' + (isError ? 'has-error' : '')} key={row.key}>
                  <div className="edit-row">
                    <div className="line-item">
                      <button
                        title="Harga, spesifikasi dan bahan"
                        onClick={() => expand(opened ? '' : row.key)}
                      >
                        <b>{i.name}</b>
                        {opened ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <small>
                        {i.code} · {buying && row.pack ? i.pack || 'Kemasan' : i.unit}
                        {dimension && l ? ' · ' + units(l.billed) + (i.method === 'm2' ? ' m²' : ' m') : ''}
                      </small>
                    </div>
                    <input
                      data-row={row.key}
                      aria-label={'Jumlah ' + (index + 1)}
                      name={qtyName}
                      value={row.qty}
                      inputMode="decimal"
                      onChange={e => edit(index, { qty: e.target.value })}
                      aria-invalid={calculation.field === qtyName}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.ctrlKey) {
                          e.preventDefault()
                          if (dimension && !row.length) {
                            expand(row.key)
                            requestAnimationFrame(() =>
                              ref.current
                                ?.querySelector<HTMLInputElement>('[name="' + fieldName + 'length"]')
                                ?.focus()
                            )
                          } else inputRef.current?.focus()
                        }
                      }}
                    />
                    <input
                      aria-label={'Harga ' + (index + 1)}
                      name={fieldName + 'rate'}
                      className="num"
                      inputMode="numeric"
                      value={row.rate}
                      onChange={e => edit(index, { rate: e.target.value })}
                      onFocus={e => e.target.select()}
                    />
                    <b className="num">{l ? rp(l.gross - l.cut) : '—'}</b>
                    <IconButton
                      label={'Hapus ' + i.name}
                      icon={Trash2}
                      onClick={() => {
                        setRows(rows.filter(r => r.key !== row.key))
                        clear()
                      }}
                    />
                  </div>
                  {dimension && (
                    <div className="row-mini">
                      <Input
                        label="Panjang (cm)"
                        name={fieldName + 'length'}
                        value={row.length}
                        inputMode="decimal"
                        onValue={length => edit(index, { length })}
                      />
                      {i.method === 'm2' && (
                        <Input
                          name={fieldName + 'width'}
                          label="Lebar (cm)"
                          inputMode="decimal"
                          value={row.width}
                          onValue={width => edit(index, { width })}
                        />
                      )}
                      {l && (
                        <span>
                          Tagihan{' '}
                          <b>
                            {units(l.billed)} {i.method === 'm2' ? 'm²' : 'm'}
                          </b>
                        </span>
                      )}
                    </div>
                  )}
                  {buying && ['goods', 'material'].includes(i.kind) && (
                    <div className="row-mini">
                      <Toggle
                        label={'Beli per ' + (i.pack || 'kemasan')}
                        checked={row.pack}
                        onValue={pack => {
                          let rate = row.rate
                          if (pack && Number(rate) === i.cost) rate = String(price(i.cost, i.factor))
                          if (!pack && Number(rate) === price(i.cost, i.factor)) rate = String(i.cost)
                          edit(index, { pack, rate })
                        }}
                      />
                      {row.pack && (
                        <>
                          <Input
                            label={row.toArea ? 'Panjang rol (m)' : 'Isi / kemasan'}
                            value={row.factor}
                            inputMode="decimal"
                            onValue={factor => edit(index, { factor })}
                          />
                          {['m2', 'm²'].includes(i.unit) && (
                            <Toggle
                              checked={row.toArea}
                              onValue={toArea => edit(index, { toArea })}
                              label="Rol ke m²"
                            />
                          )}
                          {row.toArea && (
                            <Input
                              label="Lebar rol (m)"
                              inputMode="decimal"
                              value={row.rollWidth}
                              onValue={rollWidth => edit(index, { rollWidth })}
                            />
                          )}
                          {l && (
                            <b>
                              {units(l.baseQ)} {i.unit}
                            </b>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {opened && (
                    <div className="expanded-row">
                      <div className="grid-fields">
                        <Discount
                          amount={row.discount}
                          mode={row.discountMode}
                          label="Diskon baris"
                          change={(discount, discountMode) => edit(index, { discount, discountMode })}
                        />
                        {!buying && (
                          <Amount
                            label="Finishing / tambahan"
                            value={row.extra}
                            onValue={extra => edit(index, { extra })}
                          />
                        )}
                        <Input
                          label="Spesifikasi"
                          value={row.note}
                          onValue={note => edit(index, { note })}
                          placeholder="Ukuran, bahan, warna…"
                        />
                      </div>
                      {direct && ['print', 'vendor'].includes(i.kind) && (
                        <MaterialRows
                          items={state.items}
                          stocks={state.stocks}
                          value={actual}
                          index={index}
                          set={v => edit(index, { actual: v })}
                          reset={() => edit(index, { actual: undefined })}
                        />
                      )}
                    </div>
                  )}
                  {isError && <small className="red">{calculation.error}</small>}
                  {estimate?.belowCost.includes(index) && (
                    <small className="red">Harga bersih di bawah biaya stok terukur.</small>
                  )}
                </div>
              )
            })}
            {!!rows.length && (
              <div className="add-next">
                <Button kind="plain" icon={Plus} onClick={() => inputRef.current?.focus()}>
                  Tambah item
                </Button>
                <small>Klik nama item untuk menyesuaikan rincian.</small>
              </div>
            )}
            {!!estimate?.usage.length && (
              <div className="usage">
                <b>
                  <Layers3 size={16} /> {order ? 'Estimasi kebutuhan' : 'Pemakaian stok'}
                </b>
                {estimate.usage.map((p: { itemId: string; q: number; cost: number; shortage: number }) => (
                  <div key={p.itemId} className={p.shortage ? 'red' : ''}>
                    <span>{itemMap.get(p.itemId)?.name}</span>
                    <span>
                      {units(p.q)} {itemMap.get(p.itemId)?.unit} · tersedia{' '}
                      {units(balances.get(p.itemId)?.qty || 0)}
                    </span>
                    <b>{rp(p.cost)}</b>
                  </div>
                ))}
                {order && <small>Stok berubah saat pemakaian aktual atau penyerahan barang jadi.</small>}
              </div>
            )}
            {!!estimate && q.lines.some(l => l.kind === 'print') && (
              <p className="simulation">
                Simulasi margin <b>{rp(estimate.margin)}</b> ·{' '}
                {estimate.unpricedInk
                  ? 'Ada biaya tinta yang belum diperhitungkan.'
                  : 'Estimasi tinta ' + rp(estimate.ink) + '.'}{' '}
                {estimate.incomplete ? 'Sebagian biaya langsung belum tercatat.' : ''} Simulasi tidak masuk
                jurnal.
              </p>
            )}
          </div>
          <div className="editor-note">
            <input
              aria-label="Catatan transaksi"
              placeholder={order ? 'Catatan produksi…' : 'Catatan transaksi (opsional)…'}
              value={values.note}
              onChange={e => update('note', e.target.value)}
            />
            <Button icon={Save} onClick={saveDraft} disabled={busy}>
              Simpan draf
            </Button>
          </div>
        </div>
        <aside className="checkout">
          <div className="checkout-scroll">
            {order && (
              <>
                <h3>Detail pesanan</h3>
                {field('title', 'Nama pekerjaan', { placeholder: 'Contoh: Banner toko' })}
                <div className="grid-fields">
                  {field('party', 'Nama pemesan')}
                  {field('phone', 'WhatsApp')}
                </div>
                {field('deadline', 'Tenggat', { type: 'date', min: values.date })}
                <details>
                  <summary>Brief dan revisi desain</summary>
                  <div className="stack tight">
                    {field('designType', 'Jenis desain')}
                    {field('revisionLimit', 'Batas revisi', { inputMode: 'numeric', placeholder: '0' })}
                    <Area label="Brief" value={values.brief} onValue={v => update('brief', v)} />
                  </div>
                </details>
              </>
            )}
            {buying && (
              <>
                <Select label="Penerimaan barang" value={values.receive} onValue={v => update('receive', v)}>
                  <option value="full">Diterima seluruhnya</option>
                  <option value="ordered">Dipesan</option>
                  <option value="shipping">Dalam pengiriman</option>
                </Select>
                <details>
                  <summary>Penjual, marketplace & resi</summary>
                  <div className="stack tight">
                    {!credit && field('party', 'Nama toko / penjual')}
                    {field('source', 'Sumber pembelian', { placeholder: 'Toko fisik, online, perorangan…' })}
                    {field('store', 'Marketplace')}
                    {field('reference', 'Nomor pesanan')}
                    {field('tracking', 'Nomor resi')}
                    {field('invoice', 'Faktur penjual')}
                  </div>
                </details>
              </>
            )}
            <h3>Rincian biaya</h3>
            <div className="grid-fields">
              <Discount
                amount={values.discount}
                mode={values.discountMode}
                change={(discount, discountMode) => setValues(s => ({ ...s, discount, discountMode }))}
              />
              {buying ? priceField('freight', 'Ongkir') : priceField('surcharge', 'Biaya tambahan')}
              {buying && (
                <>
                  {priceField('service', 'Layanan terkait')}
                  {priceField('expense', 'Biaya lain (beban)')}
                </>
              )}
            </div>
            <div className="money-list">
              <div>
                <span>Subtotal ({rows.length} item)</span>
                <b>{rp(q.gross)}</b>
              </div>
              {q.cut > 0 && (
                <div>
                  <span>Diskon</span>
                  <b>−{rp(q.cut)}</b>
                </div>
              )}
              {q.surcharge + q.expense > 0 && (
                <div>
                  <span>Biaya tambahan</span>
                  <b>{rp(q.surcharge + q.expense)}</b>
                </div>
              )}
            </div>
            <h3>{order ? 'Uang muka pelanggan' : 'Pembayaran'}</h3>
            <div className="pay-options">
              {[
                ['full', 'Lunas'],
                ['part', direct ? 'Nominal' : 'Sebagian'],
                ['none', order ? 'Tanpa DP' : 'Belum bayar']
              ].map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={values.pay === k}
                  onClick={() => {
                    update('pay', k)
                    if (k === 'part')
                      requestAnimationFrame(() =>
                        ref.current?.querySelector<HTMLInputElement>('[name="paid"]')?.focus()
                      )
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {values.pay !== 'none' &&
              (values.pay === 'full' ? payments.slice(0, 1) : payments).map((p, i) => (
                <div className="payment-line" key={i}>
                  <CashSelect
                    label={buying ? 'Akun pembayaran' : 'Akun penerimaan'}
                    value={p.account}
                    onValue={account => payment(i, { account })}
                  />
                  {values.pay === 'part' && (
                    <Amount
                      label={order ? 'Nominal DP' : 'Dibayar'}
                      name="paid"
                      value={p.amount}
                      onValue={amount => payment(i, { amount })}
                    />
                  )}
                  {i > 0 && (
                    <IconButton
                      icon={Trash2}
                      label="Hapus pembayaran"
                      onClick={() => setPayments(payments.filter((_, j) => j !== i))}
                    />
                  )}
                </div>
              ))}
            {values.pay === 'part' && (
              <Button
                kind="plain"
                icon={Plus}
                onClick={() => setPayments([...payments, { account: defaultAccount, amount: '' }])}
              >
                Akun lain
              </Button>
            )}
            {credit && (
              <div className="credit-fields">
                <h3>{direct ? 'Tagihan piutang' : 'Utang pembelian'}</h3>
                {field('party', direct ? 'Nama pihak yang berutang' : 'Nama kreditur', {
                  placeholder: 'Ketik nama',
                  name: direct ? 'Nama pihak' : 'Nama kreditur'
                })}
                {field('due', 'Jatuh tempo', { type: 'date', min: values.date, name: 'Jatuh tempo' })}
                {field('phone', 'Telepon (opsional)')}
              </div>
            )}
            {order && <small>Pembayaran menjadi DP sampai pekerjaan diserahkan.</small>}
            {buying && values.receive !== 'full' && (
              <small>
                Stok dan beban bertambah saat barang diterima. Pembayaran sekarang menjadi uang muka.
              </small>
            )}
          </div>
          <div className="pay-bottom">
            {problem.message ? (
              <Notice tone="bad">{problem.message}</Notice>
            ) : calculation.error ? (
              <Notice tone="warn">{calculation.error}</Notice>
            ) : !!shortage.length && direct ? (
              <Notice tone="bad">
                Stok {itemMap.get(shortage[0].itemId)?.name} kurang {units(shortage[0].shortage)}{' '}
                {itemMap.get(shortage[0].itemId)?.unit}.
              </Notice>
            ) : estimate && estimate.known > total ? (
              <Notice tone="warn">Harga di bawah biaya bahan yang diketahui.</Notice>
            ) : null}
            <div className="final-total">
              <b>Total</b>
              <strong>{rp(total)}</strong>
            </div>
            <div className="final-due">
              <span>{paid > total ? 'Kembalian' : order ? 'Sisa pesanan' : 'Sisa tagihan'}</span>
              <b>{rp(Math.abs(total - paid))}</b>
            </div>
            <Button kind="primary" icon={Check} className="large" disabled={busy} onClick={submit}>
              {busy
                ? 'Menyimpan…'
                : buying
                  ? 'Konfirmasi pembelian'
                  : order
                    ? 'Buat pesanan'
                    : 'Konfirmasi penjualan'}
              <kbd>F8</kbd>
            </Button>
          </div>
        </aside>
      </div>
      {cancel && (
        <div className="cancel-edit" role="alertdialog" aria-modal="true" aria-label="Tutup tanpa menyimpan">
          <div className="card">
            <h2>Tutup tanpa menyimpan?</h2>
            <p>Perubahan pada formulir ini akan hilang.</p>
            <div className="action-row">
              <Button onClick={() => askCancel(false)} autoFocus>
                Kembali
              </Button>
              <Button kind="danger" onClick={close}>
                Buang perubahan
              </Button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  )
}
