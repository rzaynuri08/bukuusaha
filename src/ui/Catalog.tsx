import { useState, useMemo } from 'react'
import {
  Box,
  Boxes,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  ImagePlus,
  PackageOpen,
  Pencil,
  Plus,
  RefreshCcw,
  Save,
  Trash2,
  Upload,
  AlertTriangle,
  BookOpen,
  PenTool,
  Printer,
  Droplets,
  SlidersHorizontal
} from 'lucide-react'
import { kinds, methods, stockTypes, sellTypes, buyTypes, itemData } from '../domain/pricing.mjs'
import { today, units } from '../domain/numbers.mjs'
import {
  Badge,
  Button,
  Card,
  DialogBox,
  FormButtons,
  IconButton,
  Input,
  Amount,
  Area,
  Notice,
  Pager,
  SearchBox,
  Select,
  Table,
  Title,
  Toggle,
  Tabs
} from './atoms'
import { useBook, useProblem, unwrap, useData, useTask } from './hooks'
import { rp, findText, number, shortDate } from './format'
import { Metric } from './Dashboard'
import type { Item, ItemKind, Overlay, CountLine, Imported } from './model'

function ItemLabel({ item }: { item: Item }) {
  const Icon =
    item.kind === 'service' ? PenTool : item.kind === 'ink' ? Droplets : item.kind === 'print' ? Printer : Box
  return (
    <div className="cell-name">
      <span className="soft-icon teal">
        <Icon size={17} />
      </span>
      <span>
        <b>{item.name}</b>
        <small>
          {item.code}
          {item.barcode ? ' · ' + item.barcode : ''}
        </small>
      </span>
    </div>
  )
}

export function Catalog() {
  const { state, open } = useBook()
  const task = useTask()
  const [q, setQ] = useState(''),
    [kind, setKind] = useState(''),
    [category, setCategory] = useState(''),
    [status, setStatus] = useState('active')
  const [offset, offsetTo] = useState(0)
  const groups = [...new Set(state.items.map(i => i.category).filter(Boolean))].sort()
  const filtered = state.items.filter(
    i =>
      (!status || i.active === (status === 'active')) &&
      (!kind || i.kind === kind) &&
      (!category || i.category === category) &&
      findText(q, i.code, i.name, i.barcode, i.category)
  )
  const create = () => open({ kind: 'item' })
  return (
    <div className="page">
      <Title name="Produk & jasa" subtitle="Atur harga, satuan, komposisi bahan, dan status item.">
        <Button
          icon={Download}
          onClick={() =>
            task(
              () =>
                unwrap(window.buku.export({ format: 'xlsx', catalog: true, ids: filtered.map(i => i.id) })),
              'Katalog diekspor.'
            )
          }
        >
          Ekspor
        </Button>
        <Button icon={Upload} onClick={() => open({ kind: 'import' })}>
          Impor Excel
        </Button>
        <Button kind="primary" icon={Plus} onClick={create}>
          Tambah item
        </Button>
      </Title>
      <Card className="table-card">
        <div className="filters">
          <SearchBox
            value={q}
            set={v => {
              setQ(v)
              offsetTo(0)
            }}
            placeholder="Nama, kode, atau barcode…"
          />
          <select
            aria-label="Jenis item"
            value={kind}
            onChange={e => {
              setKind(e.target.value)
              offsetTo(0)
            }}
          >
            <option value="">Semua jenis</option>
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Kategori"
            value={category}
            onChange={e => {
              setCategory(e.target.value)
              offsetTo(0)
            }}
          >
            <option value="">Semua kategori</option>
            {groups.map(g => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select
            aria-label="Status item"
            value={status}
            onChange={e => {
              setStatus(e.target.value)
              offsetTo(0)
            }}
          >
            <option value="">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>
        <Table
          heads={['Item', 'Jenis', 'Kategori', 'Satuan', 'Harga beli', 'Harga jual', 'Status', '']}
          nums={[4, 5]}
          empty={!filtered.length}
          emptyText={
            state.items.length ? 'Ubah filter pencarian.' : 'Tambahkan produk, jasa atau bahan pertama Anda.'
          }
          action={!state.items.length && <Button onClick={create}>Tambah item</Button>}
        >
          {filtered.slice(offset, offset + 50).map(i => (
            <tr key={i.id}>
              <td>
                <button className="table-action" onClick={() => open({ kind: 'item', id: i.id })}>
                  <ItemLabel item={i} />
                </button>
              </td>
              <td>{kinds[i.kind]}</td>
              <td>{i.category || '—'}</td>
              <td>{i.unit}</td>
              <td className="num">{buyTypes.includes(i.kind) ? rp(i.cost) : '—'}</td>
              <td className="num bold">
                {sellTypes.includes(i.kind)
                  ? rp(i.rate) + (i.method === 'm2' ? '/m²' : i.method === 'm' ? '/m' : '')
                  : '—'}
              </td>
              <td>
                <Badge tone={i.active ? 'green' : 'neutral'}>{i.active ? 'Aktif' : 'Nonaktif'}</Badge>
              </td>
              <td>
                <IconButton
                  label={'Ubah ' + i.name}
                  icon={Pencil}
                  onClick={() => open({ kind: 'item', id: i.id })}
                />
              </td>
            </tr>
          ))}
        </Table>
        <div className="table-foot">
          <small>{number(filtered.length)} item</small>
          <Pager offset={offset} set={offsetTo} more={offset + 50 < filtered.length} />
        </div>
      </Card>
    </div>
  )
}

type ComponentInfo = { itemId: string; qty: string; bySize: boolean }
export function ItemForm({ overlay }: { overlay: Overlay }) {
  const { state, transact, refresh } = useBook()
  const previous = state.items.find(p => p.id === overlay.id)
  const seed = previous ? itemData(previous) : undefined
  const [values, setValues] = useState<Record<string, string>>(() => ({
    name: previous?.name || '',
    code: previous?.code || 'ITM-' + String(state.items.length + 1).padStart(4, '0'),
    unit: previous?.unit || 'lembar',
    method: previous?.method || 'unit',
    category: previous?.category || '',
    barcode: previous?.barcode || '',
    rate: previous ? String(previous.rate) : '',
    cost: previous ? String(previous.cost) : '',
    ink: String(previous?.ink ?? ''),
    note: previous?.note || '',
    min: seed?.min || '',
    pack: previous?.pack || '',
    factor: seed?.factor || '1',
    minPrice: String(previous?.minPrice || ''),
    minSize: seed?.minSize || '',
    step: seed?.step || ''
  }))
  const [kind, setKind] = useState<ItemKind>(previous?.kind || (overlay.data?.kind as ItemKind) || 'print')
  const [active, setActive] = useState(previous?.active !== false)
  const [parts, setParts] = useState<ComponentInfo[]>(seed?.parts || [])
  const { problem, handle, invalid, clear } = useProblem()
  const attach = useTask()
  const files = useData('attachments', { target: overlay.id }, !!previous)
  const materials = state.items.filter(i => i.active && i.kind === 'material' && i.id !== previous?.id)
  const tracked = stockTypes.includes(kind),
    sale = sellTypes.includes(kind)
  const update = (key: string, value: string) => {
    setValues(s => ({ ...s, [key]: value }))
    clear()
  }
  const field = (key: string, label: string, placeholder = '', list?: string) => (
    <Input
      name={key}
      label={label}
      value={values[key]}
      placeholder={placeholder}
      error={invalid(key) || invalid(label)}
      list={list}
      onValue={s => update(key, s)}
    />
  )
  const amount = (key: string, label: string) => (
    <Amount label={label} name={key} value={values[key]} error={invalid(key)} onValue={v => update(key, v)} />
  )
  const changePart = (n: number, data: Partial<ComponentInfo>) =>
    setParts(s => s.map((x, i) => (n === i ? { ...x, ...data } : x)))
  function save() {
    const data = { ...values, kind, active, parts, id: overlay.id }
    void transact('item', data, { message: 'Item tersimpan.' }).catch(handle)
  }
  return (
    <DialogBox
      title={previous ? 'Ubah item' : 'Tambah item'}
      sub={previous ? previous.code : 'Tentukan cara penjualan dan pengelolaan stok.'}
      wide
      footer={<FormButtons text="Simpan item" />}
    >
      <form
        id="edit"
        noValidate
        className="stack"
        onSubmit={e => {
          e.preventDefault()
          save()
        }}
      >
        <div className="grid-fields">
          {field('name', 'Nama', 'Misalnya Print warna A4')}
          {field('code', 'Kode')}
          <Select
            label="Jenis"
            name="kind"
            value={kind}
            onValue={s => {
              const k = s as ItemKind
              setKind(k)
              if (!previous) {
                update(
                  'unit',
                  {
                    service: 'desain',
                    vendor: 'proyek',
                    goods: 'pcs',
                    ink: 'botol',
                    print: 'lembar',
                    material: 'lembar',
                    supply: 'pcs'
                  }[k]
                )
              }
            }}
          >
            {Object.entries(kinds).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </Select>
          {field('unit', 'Satuan', 'lembar', 'units')}
          <datalist id="units">
            {['lembar', 'pcs', 'box', 'buku', 'file', 'desain', 'proyek', 'meter', 'm²', 'botol', 'pak'].map(
              v => (
                <option key={v}>{v}</option>
              )
            )}
          </datalist>
          {field('category', 'Kategori', 'Opsional', 'categories')}
          <datalist id="categories">
            {Array.from(new Set(state.items.map(i => i.category).filter(Boolean))).map(c => (
              <option key={c}>{c}</option>
            ))}
          </datalist>
          {field('barcode', 'Barcode', 'Opsional')}
        </div>
        {['material', 'supply'].includes(kind) && (
          <Toggle
            label="Kelola stok"
            checked={kind === 'material'}
            onValue={on => setKind(on ? 'material' : 'supply')}
            hint="Bahan tanpa stok langsung dibebankan saat diterima."
          />
        )}
        {kind === 'ink' && (
          <Notice>
            Tinta menjadi beban pada saat diterima. Tidak ada stok atau pengurangan tinta otomatis.
          </Notice>
        )}
        <div className="form-block">
          <h3>Harga dan satuan</h3>
          <div className="grid-fields">
            {sale && (
              <Select label="Metode harga" value={values.method} onValue={v => update('method', v)}>
                {Object.entries(methods).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            )}
            {sale &&
              amount(
                'rate',
                'Harga jual' + (values.method === 'm2' ? ' per m²' : values.method === 'm' ? ' per m' : '')
              )}
            {buyTypes.includes(kind) && amount('cost', 'Harga beli acuan / ' + (values.unit || 'unit'))}
            {sale && amount('minPrice', 'Harga minimum per baris')}
            {sale && ['m2', 'm'].includes(values.method) && (
              <>
                {field('step', 'Pembulatan ukuran (cm)', '0')}
                {field('minSize', values.method === 'm2' ? 'Luas minimum (m²)' : 'Panjang minimum (m)', '0')}
              </>
            )}
            {kind === 'print' && amount('ink', 'Estimasi tinta per hasil (opsional)')}
            {tracked && field('min', 'Stok minimum', '0')}
            {tracked && (
              <>
                {field('pack', 'Nama kemasan', 'rim, pak, rol…')}
                {field('factor', 'Isi per kemasan', '500')}
              </>
            )}
          </div>
        </div>
        {['print', 'vendor'].includes(kind) && (
          <div className="form-block stack tight">
            <div className="section-heading">
              <h3>Komposisi bahan</h3>
              <Button
                kind="plain"
                icon={Plus}
                disabled={!materials.length}
                onClick={() =>
                  setParts([
                    ...parts,
                    {
                      itemId: materials.find(x => !parts.some(p => p.itemId === x.id))?.id || '',
                      qty: '1',
                      bySize: false
                    }
                  ])
                }
              >
                Tambah bahan
              </Button>
            </div>
            {!parts.length && (
              <small>
                {materials.length
                  ? 'Opsional. Pemakaian aktual bisa disesuaikan saat transaksi.'
                  : 'Tambahkan bahan terukur sebelum mengatur komposisi.'}
              </small>
            )}
            {parts.map((p, i) => (
              <div key={i} className="form-row">
                <Select label="Bahan" value={p.itemId} onValue={v => changePart(i, { itemId: v })}>
                  <option value="">Pilih bahan</option>
                  {materials.map(m => (
                    <option value={m.id} key={m.id}>
                      {m.name} · {m.unit}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Kebutuhan"
                  value={p.qty}
                  onValue={v => changePart(i, { qty: v })}
                  inputMode="decimal"
                />
                <Select
                  label="Dasar perhitungan"
                  value={p.bySize ? 'size' : 'unit'}
                  onValue={v => changePart(i, { bySize: v === 'size' })}
                >
                  <option value="unit">Per hasil</option>
                  <option value="size">Ukuran aktual</option>
                </Select>
                <IconButton
                  label="Hapus komposisi"
                  icon={Trash2}
                  onClick={() => setParts(parts.filter((_, j) => i !== j))}
                />
              </div>
            ))}
          </div>
        )}
        <Area label="Deskripsi" value={values.note} rows={2} onValue={s => update('note', s)} />
        <div className="section-heading">
          <Toggle
            checked={active}
            onValue={setActive}
            label="Item aktif"
            hint="Item nonaktif tetap tersimpan di riwayat."
          />
          {previous && (
            <div className="action-row">
              {files.data?.[0]?.thumbnail && (
                <img className="thumb" src={files.data[0].thumbnail} alt="Gambar produk" />
              )}
              <Button
                icon={ImagePlus}
                onClick={() =>
                  attach(async () => {
                    const out = await unwrap(window.buku.attach({ scope: 'product', target: previous.id }))
                    if (out) await refresh()
                    return out
                  })
                }
              >
                Pilih gambar
              </Button>
            </div>
          )}
        </div>
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}

export function ImportDialog() {
  const { transact } = useBook()
  const [data, set] = useState<Imported>([])
  const { problem, handle } = useProblem()
  const [offset, move] = useState(0)
  const errors = data.filter(r => r.error)
  return (
    <DialogBox
      title="Impor katalog Excel"
      wide
      sub="Gunakan kolom dari hasil ekspor katalog. Bahan komposisi boleh disertakan dalam berkas yang sama."
      footer={<FormButtons form="import" text="Impor item" disabled={!data.length || !!errors.length} />}
    >
      <form
        id="import"
        className="stack"
        onSubmit={e => {
          e.preventDefault()
          void transact('importItems', { items: data.map(r => r.data) }).catch(handle)
        }}
      >
        <Button
          icon={FileSpreadsheet}
          onClick={() =>
            void unwrap(window.buku.previewImport())
              .then(d => {
                if (d) {
                  set(d)
                  move(0)
                }
              })
              .catch(handle)
          }
        >
          Pilih berkas .xlsx
        </Button>
        {!!data.length && (
          <>
            <Notice tone={errors.length ? 'warn' : 'good'}>
              {data.length} baris · {errors.length} kesalahan.{' '}
              {errors.length ? 'Perbaiki berkas sebelum impor.' : 'Data siap diimpor.'}
            </Notice>
            <Table heads={['Baris', 'Kode', 'Nama', 'Pemeriksaan']}>
              {data.slice(offset, offset + 50).map(r => (
                <tr key={r.line}>
                  <td>{r.line}</td>
                  <td>{r.code}</td>
                  <td>{r.name}</td>
                  <td className={r.error ? 'red' : 'green-text'}>{r.error || 'Siap'}</td>
                </tr>
              ))}
            </Table>
            <Pager offset={offset} set={move} more={offset + 50 < data.length} />
          </>
        )}
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}

export function Inventory() {
  const { state, open, go, params } = useBook()
  const [q, set] = useState(''),
    [filter, show] = useState(params.low ? 'low' : 'all')
  const [offset, move] = useState(0)
  const list = state.stocks.filter(
    s =>
      (filter === 'all' || (filter === 'low' && s.low) || (filter === 'zero' && !s.qty)) &&
      findText(q, s.code, s.name, s.category)
  )
  return (
    <div className="page">
      <Title name="Persediaan" subtitle="Saldo bahan terukur dan barang jadi.">
        <Button icon={AlertTriangle} onClick={() => open({ kind: 'action', action: 'waste' })}>
          Gagal cetak
        </Button>
        <Button icon={ClipboardCheck} onClick={() => open({ kind: 'count' })}>
          Stok opname
        </Button>
        <Button kind="primary" icon={Plus} onClick={() => open({ kind: 'editor', mode: 'purchase' })}>
          Beli bahan
        </Button>
      </Title>
      <div className="metrics three">
        <Metric
          icon={Boxes}
          name="Nilai persediaan"
          value={rp(state.stocks.reduce((a, s) => a + s.value, 0))}
          foot={state.stocks.length + ' item terukur'}
          onClick={() => go('reports', { type: 'inventory' })}
        />
        <Metric
          icon={AlertTriangle}
          name="Mencapai minimum"
          tone="amber"
          value={number(state.stocks.filter(s => s.low).length)}
          foot="Termasuk stok habis"
          onClick={() => {
            show('low')
            move(0)
          }}
        />
        <Metric
          icon={PackageOpen}
          name="Stok habis"
          tone="rose"
          value={number(state.stocks.filter(s => !s.qty).length)}
          foot="Tidak tersedia untuk dijual"
          onClick={() => {
            show('zero')
            move(0)
          }}
        />
      </div>
      {state.drafts
        .filter(d => d.type === 'count')
        .map(d => (
          <div className="setup-line" key={d.id}>
            <ClipboardCheck size={18} />
            <span>
              Draf opname · {shortDate(d.date)} · {d.lines.length} item
            </span>
            <Button onClick={() => open({ kind: 'count', id: d.id })}>Lanjutkan</Button>
          </div>
        ))}
      <Card className="table-card">
        <div className="filters">
          <SearchBox
            value={q}
            set={s => {
              set(s)
              move(0)
            }}
            placeholder="Nama atau kode bahan…"
          />
          <Tabs
            value={filter}
            set={v => {
              show(v)
              move(0)
            }}
            list={{ all: 'Semua', low: 'Menipis', zero: 'Habis' }}
          />
        </div>
        <Table
          heads={['Bahan / barang', 'Saldo', 'Minimum', 'Biaya rata-rata', 'Nilai stok', 'Status', '']}
          nums={[1, 2, 3, 4]}
          empty={!list.length}
          emptyText="Cek filter atau tambahkan item di katalog."
        >
          {list.slice(offset, offset + 50).map(s => (
            <tr key={s.id}>
              <td>
                <button
                  className="table-action"
                  onClick={() => go('reports', { type: 'moves', itemId: s.id })}
                >
                  <b>{s.name}</b>
                  <small>{s.code}</small>
                </button>
              </td>
              <td className="num bold">
                {units(s.qty)} {s.unit}
              </td>
              <td className="num">{units(s.min)}</td>
              <td className="num">{rp(s.avg)}</td>
              <td className="num bold">{rp(s.value)}</td>
              <td>
                <Badge tone={!s.active ? 'neutral' : !s.qty ? 'red' : s.low ? 'orange' : 'green'}>
                  {!s.active ? 'Nonaktif' : !s.qty ? 'Habis' : s.low ? 'Menipis' : 'Cukup'}
                </Badge>
              </td>
              <td>
                <div className="action-row">
                  <IconButton
                    label="Kartu stok"
                    icon={BookOpen}
                    onClick={() => go('reports', { type: 'moves', itemId: s.id })}
                  />
                  <IconButton
                    label="Sesuaikan stok"
                    disabled={!s.active}
                    icon={SlidersHorizontal}
                    onClick={() => open({ kind: 'action', action: 'adjust', id: s.id })}
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
        <Pager offset={offset} set={move} more={offset + 50 < list.length} />
      </Card>
    </div>
  )
}

export function CountDialog({ overlay }: { overlay: Overlay }) {
  const { state, transact, open } = useBook()
  const draft = state.drafts.find(d => d.id === overlay.id)
  const [lines, set] = useState<CountLine[]>(draft?.lines || [])
  const [date, setDate] = useState(today())
  const [q, search] = useState('')
  const { handle, problem } = useProblem()
  const [offset, move] = useState(0)
  const stocks = useMemo(() => state.stocks.filter(s => s.active), [state.stocks])
  const current = useMemo(() => new Map(stocks.map(s => [s.id, s])), [stocks])
  const start = (s: (typeof stocks)[number]) => ({
    itemId: s.id,
    system: s.qty,
    physical: '',
    value: '',
    reason: ''
  })
  const selected = new Map(lines.map(l => [l.itemId, l]))
  const filtered = stocks.filter(s => (!draft || selected.has(s.id)) && findText(q, s.code, s.name))
  function update(id: string, delta: Partial<CountLine>) {
    set(old => old.map(r => (r.itemId === id ? { ...r, ...delta } : r)))
  }
  const dirty = lines.some(
    l =>
      current.get(l.itemId)?.qty !== l.system ||
      (l.lastId !== undefined && current.get(l.itemId)?.lastId !== l.lastId)
  )
  const save = (refresh = false) =>
    void transact(
      'countDraft',
      { id: draft?.id, lines, refresh, replaces: overlay.data?.replaces },
      {
        stay: refresh || !draft,
        message: refresh ? 'Jumlah sistem dimuat ulang. Periksa hasil fisik.' : 'Draf opname tersimpan.'
      }
    )
      .then(r => {
        if (!draft || refresh) open({ kind: 'count', id: r.target })
        if (refresh)
          set(
            lines.map(l => ({
              ...l,
              system: current.get(l.itemId)?.qty ?? l.system,
              lastId: current.get(l.itemId)?.lastId
            }))
          )
      })
      .catch(handle)
  return (
    <DialogBox
      title={draft ? 'Hitung stok fisik' : 'Mulai stok opname'}
      sub={
        draft?.replaces || overlay.data?.replaces
          ? 'Opname pengganti. Selisih dicatat saat konfirmasi.'
          : 'Draf tidak mengubah saldo. Selisih dicatat saat konfirmasi.'
      }
      wide
      footer={
        <FormButtons
          disabled={!lines.length}
          text={draft ? 'Konfirmasi opname' : 'Mulai menghitung'}
          extra={
            draft ? (
              <>
                <Button
                  kind="quiet"
                  onClick={() => void transact('dropDraft', { id: draft.id }).catch(handle)}
                >
                  Hapus draf
                </Button>
                <Button onClick={() => save()} icon={Save}>
                  Simpan draf
                </Button>
              </>
            ) : null
          }
        />
      }
    >
      <form
        id="edit"
        className="stack"
        onSubmit={e => {
          e.preventDefault()
          if (!draft) save()
          else void transact('count', { date, draftId: draft.id, lines }, { detail: true }).catch(handle)
        }}
      >
        <div className="action-row">
          <SearchBox
            value={q}
            set={s => {
              search(s)
              move(0)
            }}
          />
          {draft ? (
            <>
              <input
                aria-label="Tanggal opname"
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
              />
              <Button icon={RefreshCcw} onClick={() => save(true)}>
                Periksa ulang
              </Button>
            </>
          ) : (
            <Button onClick={() => set(lines.length === stocks.length ? [] : stocks.map(start))}>
              {lines.length === stocks.length ? 'Batal pilih semua' : 'Pilih semua'}
            </Button>
          )}
          <small>{lines.length} dipilih</small>
        </div>
        {dirty && draft && <Notice tone="warn">Ada perubahan stok. Periksa ulang sebelum konfirmasi.</Notice>}
        <Table
          heads={draft ? ['Item', 'Sistem', 'Fisik', 'Alasan selisih'] : ['Pilih', 'Item', 'Saldo']}
          empty={!filtered.length}
        >
          {filtered.slice(offset, offset + 50).map(s => {
            const l = selected.get(s.id)
            return (
              <tr key={s.id}>
                {!draft && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={'Pilih ' + s.name}
                      checked={!!l}
                      onChange={e =>
                        set(e.target.checked ? [...lines, start(s)] : lines.filter(x => x !== l))
                      }
                    />
                  </td>
                )}
                <td>
                  {s.name}
                  <small>{s.unit}</small>
                </td>
                <td>{units(l?.system ?? s.qty)}</td>
                {draft && l && (
                  <>
                    <td>
                      <input
                        aria-label={'Fisik ' + s.name}
                        inputMode="decimal"
                        className="short-input"
                        value={l.physical}
                        onChange={e => update(s.id, { physical: e.target.value })}
                      />
                      {!l.system && Number(l.physical) > 0 && (
                        <Amount
                          label="Nilai tambahan"
                          value={l.value}
                          onValue={value => update(s.id, { value })}
                        />
                      )}
                    </td>
                    <td>
                      <input
                        aria-label={'Alasan ' + s.name}
                        value={l.reason}
                        onChange={e => update(s.id, { reason: e.target.value })}
                      />
                    </td>
                  </>
                )}
              </tr>
            )
          })}
        </Table>
        <Pager offset={offset} set={move} more={offset + 50 < filtered.length} />
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}
