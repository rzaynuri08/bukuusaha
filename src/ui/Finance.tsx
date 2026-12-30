import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpCircle,
  ArrowDownCircle,
  Banknote,
  Clock3,
  Landmark,
  Wallet,
  Plus,
  Printer,
  HandCoins,
  Trash2,
  Undo2
} from 'lucide-react'
import { billNames, incoming } from '../domain/accounts.mjs'
import { today, money } from '../domain/numbers.mjs'
import {
  Area,
  Button,
  Card,
  CashSelect,
  DialogBox,
  FormButtons,
  IconButton,
  Input,
  Amount,
  Notice,
  Select,
  Title,
  Table,
  Toggle,
  Tabs,
  Badge,
  LinkDoc,
  Pager,
  Period,
  SearchBox
} from './atoms'
import { useBook, useData, useProblem, unwrap, useTask } from './hooks'
import { addDays, findText, period, rp, shortDate, signed } from './format'
import { Metric } from './Dashboard'
import type { Action, Overlay } from './model'

const cashTypes = { cash: 'Kas tunai', bank: 'Bank', wallet: 'Dompet digital' }
const financeTypes: Record<string, string> = {
  income: 'Pemasukan lain',
  expense: 'Pengeluaran',
  transfer: 'Transfer',
  capital: 'Setoran modal',
  draw: 'Prive'
}
const initAmount = (s: string) => {
  try {
    return money(s)
  } catch {
    return 0
  }
}

export function Cash() {
  const { state, open, go } = useBook()
  const [dates, setDates] = useState(period())
  const [account, setAccount] = useState('')
  const [offset, setOffset] = useState(0)
  const { data: cash, error } = useData('cash', { ...dates, account, offset, limit: 51 })
  const byId = new Map(state.accounts.map(a => [a.id, a]))
  const cashAccounts = cash?.balances || []
  const action = (a: Action) => open({ kind: 'finance', action: a, data: { account } })
  return (
    <div className="page">
      <Title name="Kas & bank" subtitle="Mutasi tunai, rekening bank, dan dompet digital.">
        <Button icon={Plus} onClick={() => open({ kind: 'account' })}>
          Akun
        </Button>
        <Button icon={ArrowLeftRight} onClick={() => action('transfer')}>
          Transfer
        </Button>
        <Button kind="primary" icon={Plus} onClick={() => action('expense')}>
          Transaksi kas
        </Button>
      </Title>
      <div className="metrics accounts">
        {cashAccounts.map(a => (
          <Metric
            key={a.id}
            name={a.name}
            icon={a.cash === 'cash' ? Banknote : a.cash === 'bank' ? Landmark : Wallet}
            value={rp(a.balance)}
            tone={a.id === account ? 'feature' : a.cash === 'bank' ? 'violet' : 'teal'}
            foot={a.active ? 'Perubahan ' + signed(a.change) : 'Nonaktif'}
            onClick={() => {
              setAccount(account === a.id ? '' : a.id)
              setOffset(0)
            }}
          />
        ))}
      </div>
      <div className="tool-row">
        <Button icon={ArrowDownCircle} onClick={() => action('income')}>
          Pemasukan lain
        </Button>
        <Button icon={ArrowUpCircle} onClick={() => action('expense')}>
          Pengeluaran
        </Button>
        <Button icon={HandCoins} onClick={() => action('capital')}>
          Setor modal
        </Button>
        <Button icon={Undo2} onClick={() => action('draw')}>
          Prive
        </Button>
        <div className="grow" />
        <Button kind="plain" onClick={() => go('reports', { type: 'cash', account, ...dates })}>
          Laporan arus kas <ArrowRight size={15} />
        </Button>
      </div>
      <Card className="table-card">
        <div className="filters">
          <h2>Mutasi kas</h2>
          <div className="grow" />
          <select
            aria-label="Pilih akun"
            value={account}
            onChange={e => {
              setAccount(e.target.value)
              setOffset(0)
            }}
          >
            <option value="">Semua akun</option>
            {cashAccounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Period
            value={dates}
            set={s => {
              setDates(s)
              setOffset(0)
            }}
          />
        </div>
        <Notice tone="bad">{error}</Notice>
        <Table
          heads={['Tanggal', 'Referensi', 'Aktivitas', 'Akun', 'Masuk', 'Keluar']}
          nums={[4, 5]}
          empty={!cash?.rows.length}
          emptyText="Mutasi kas muncul setelah transaksi dengan akun ini tersimpan."
        >
          {cash?.rows.slice(0, 50).map(l => (
            <tr key={l.id}>
              <td>{shortDate(l.date)}</td>
              <td>
                <LinkDoc id={l.docId}>{l.no}</LinkDoc>
              </td>
              <td>
                {l.label}
                {l.memo && <small>{l.memo}</small>}
              </td>
              <td>{byId.get(l.account)?.name}</td>
              <td className="num green-text">{l.debit ? rp(l.debit) : '—'}</td>
              <td className="num">{l.credit ? rp(l.credit) : '—'}</td>
            </tr>
          ))}
        </Table>
        <Pager offset={offset} set={setOffset} more={(cash?.rows.length || 0) > 50} />
      </Card>
    </div>
  )
}

export function Bills() {
  const { open, params } = useBook()
  const { data = [], error } = useData('bills')
  const task = useTask()
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState(String(params.filter || 'open')),
    [kind, setKind] = useState('all')
  const [from, setFrom] = useState(''),
    [until, setUntil] = useState('')
  const [offset, setOffset] = useState(0)
  const tabs = { all: 'Semua', in: 'Piutang', out: 'Utang' }
  const ar = data.filter(b => incoming(b.type)).reduce((s, b) => s + b.left, 0)
  const ap = data.filter(b => !incoming(b.type)).reduce((s, b) => s + b.left, 0)
  const late = data.filter(b => b.overdue)
  const visible = data
    .filter(
      b =>
        findText(q, b.party, b.no, b.phone, b.origin, b.note) &&
        (kind === 'all' || (kind === 'in') === incoming(b.type)) &&
        (!from || b.date >= from) &&
        (!until || b.date <= until) &&
        (filter === 'all' ||
          (filter === 'open' && b.left > 0) ||
          (filter === 'late' && b.overdue) ||
          filter === b.status)
    )
    .sort((a, b) => Number(!a.left) - Number(!b.left) || a.due.localeCompare(b.due))
  const change = (fn: (v: string) => void) => (value: string) => {
    fn(value)
    setOffset(0)
  }
  return (
    <div className="page">
      <Title name="Utang & piutang" subtitle="Tinjau tagihan, tempo pembayaran, dan riwayat cicilan.">
        <Button kind="primary" icon={Plus} onClick={() => open({ kind: 'finance', action: 'manualBill' })}>
          Tagihan manual
        </Button>
      </Title>
      <div className="metrics three">
        <Metric
          name="Piutang"
          value={rp(ar)}
          foot="Termasuk refund dari penjual"
          icon={ArrowDownLeft}
          onClick={() => {
            setKind('in')
            change(setFilter)('open')
          }}
        />
        <Metric
          name="Utang"
          value={rp(ap)}
          foot="Termasuk pinjaman dan refund"
          icon={ArrowUpRight}
          tone="violet"
          onClick={() => {
            setKind('out')
            change(setFilter)('open')
          }}
        />
        <Metric
          name="Terlambat"
          value={String(late.length)}
          foot="Tagihan melewati jatuh tempo"
          icon={Clock3}
          tone="amber"
          onClick={() => {
            setKind('all')
            change(setFilter)('late')
          }}
        />
      </div>
      <Card className="table-card">
        <div className="filters">
          <SearchBox placeholder="Nama, telepon, nomor…" value={q} set={change(setQ)} />
          <Tabs list={tabs} value={kind} set={change(setKind)} />
          <select
            aria-label="Status tagihan"
            value={filter}
            onChange={e => change(setFilter)(e.target.value)}
          >
            <option value="all">Semua status</option>
            <option value="open">Belum lunas</option>
            <option value="late">Terlambat</option>
            <option>Belum dibayar</option>
            <option>Sebagian</option>
            <option>Lunas</option>
          </select>
          <details className="filter-detail">
            <summary>Tanggal tagihan</summary>
            <div className="action-row">
              <Input label="Dari" type="date" value={from} onValue={change(setFrom)} />
              <Input label="Sampai" type="date" value={until} onValue={change(setUntil)} />
              <Button
                onClick={() => {
                  setFrom('')
                  setUntil('')
                  setOffset(0)
                }}
              >
                Reset
              </Button>
            </div>
          </details>
        </div>
        <Notice tone="bad">{error}</Notice>
        <Table
          heads={['Pihak / referensi', 'Jenis', 'Jatuh tempo', 'Nilai', 'Sisa', 'Status', '']}
          nums={[3, 4]}
          empty={!visible.length}
          emptyTitle="Tidak ada tagihan yang sesuai"
          emptyText="Tagihan muncul otomatis saat masih ada transaksi kredit."
        >
          {visible.slice(offset, offset + 50).map(b => (
            <tr key={b.id}>
              <td>
                <LinkDoc id={b.docId}>{b.party}</LinkDoc>
                <small>
                  {b.origin} · {shortDate(b.date)}
                </small>
              </td>
              <td>{billNames[b.type]}</td>
              <td>
                {shortDate(b.due)}
                {b.overdue && <small className="red">Terlambat {b.days} hari</small>}
              </td>
              <td className="num">{rp(b.amount)}</td>
              <td className="num bold">{rp(b.left)}</td>
              <td>
                <Badge tone={!b.left ? 'green' : b.paid ? 'blue' : 'orange'}>{b.status}</Badge>
              </td>
              <td>
                <div className="action-row">
                  {b.left > 0 && (
                    <Button kind="soft" onClick={() => open({ kind: 'finance', action: 'pay', bill: b })}>
                      {incoming(b.type) ? 'Terima' : 'Bayar'}
                    </Button>
                  )}
                  <IconButton
                    icon={Printer}
                    label="Cetak tagihan"
                    onClick={() => task(() => unwrap(window.buku.print({ docId: b.docId, billId: b.id })))}
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
        <Pager offset={offset} set={setOffset} more={offset + 50 < visible.length} />
      </Card>
    </div>
  )
}

export function FinanceForm({ overlay }: { overlay: Overlay }) {
  const { state, transact } = useBook()
  const { problem, handle, invalid, clear } = useProblem()
  const [action, setAction] = useState<Action>(overlay.action || 'expense')
  const bill = overlay.bill
  const prior = overlay.doc
  const active = state.accounts.filter(a => a.active && a.cash)
  const account = active.find(a => a.id === overlay.data?.account)?.id || active[0]?.id || ''
  const [v, set] = useState<Record<string, string>>({
    date: today(),
    account,
    to:
      active.find(a => a.id !== account && a.id === prior?.to)?.id ||
      active.find(a => a.id !== account)?.id ||
      '',
    amount: bill ? String(bill.left) : prior ? String(prior.total) : '',
    interest: '',
    fee: String(prior?.fee || ''),
    note: prior?.note || '',
    reference: prior?.reference || '',
    party: prior?.party || '',
    phone: prior?.phone || '',
    due: prior?.due || addDays(7),
    type: prior?.billType || 'ar',
    category: prior?.categoryId || (action === 'income' ? '4201' : '6102'),
    counter: prior?.counter || '4201'
  })
  const update = (k: string, s: string) => {
    set(prev => ({ ...prev, [k]: s }))
    clear()
  }
  const manual = action === 'manualBill',
    pay = action === 'pay'
  const field = (key: string, label: string, type = 'text', placeholder = '') => (
    <Input
      type={type}
      label={label}
      name={key}
      placeholder={placeholder}
      value={v[key]}
      error={invalid(key)}
      onValue={s => update(key, s)}
    />
  )
  const amount = (key: string, label: string) => (
    <Amount name={key} label={label} value={v[key]} error={invalid(key)} onValue={s => update(key, s)} />
  )
  const title = bill
    ? incoming(bill.type)
      ? 'Terima pembayaran'
      : 'Bayar tagihan'
    : manual
      ? 'Tagihan manual'
      : 'Transaksi kas'
  return (
    <DialogBox
      title={title}
      sub={prior ? 'Pengganti ' + prior.no : undefined}
      footer={<FormButtons text={pay ? 'Simpan pembayaran' : 'Konfirmasi'} />}
    >
      <form
        id="edit"
        className="stack"
        noValidate
        onSubmit={e => {
          e.preventDefault()
          void transact(
            action,
            { ...v, billId: bill?.id, replaces: overlay.data?.replaces },
            { detail: true }
          ).catch(handle)
        }}
      >
        {bill && (
          <div className="amount-banner">
            <div>
              <b>{bill.party}</b>
              <small>
                {bill.origin} · {shortDate(bill.due)}
              </small>
            </div>
            <strong>{rp(bill.left)}</strong>
          </div>
        )}
        {!pay && !manual && !prior && (
          <Select
            label="Jenis transaksi"
            value={action}
            onValue={s => {
              setAction(s as Action)
              update('category', s === 'expense' ? '6102' : '4201')
            }}
          >
            {Object.entries(financeTypes).map(([k, t]) => (
              <option value={k} key={k}>
                {t}
              </option>
            ))}
          </Select>
        )}
        {manual && (
          <>
            <Notice>Gunakan hanya untuk tagihan yang belum dibuat oleh transaksi lain.</Notice>
            <Select
              label="Jenis tagihan"
              value={v.type}
              onValue={s => {
                update('type', s)
                update('counter', s === 'ar' ? '4201' : s === 'ap' ? '6199' : account)
              }}
            >
              <option value="ar">Piutang</option>
              <option value="ap">Utang</option>
              <option value="loan">Pinjaman</option>
            </Select>
          </>
        )}
        <div className="grid-fields">
          {field('date', 'Tanggal', 'date')}
          {amount('amount', pay ? 'Pembayaran pokok' : 'Nominal')}
        </div>
        {!manual && (
          <CashSelect
            label={
              action === 'transfer'
                ? 'Dari akun'
                : ['capital', 'income'].includes(action) || (bill && incoming(bill.type))
                  ? 'Akun penerimaan'
                  : 'Akun pembayaran'
            }
            value={v.account}
            onValue={id => {
              update('account', id)
              if (id === v.to) update('to', v.account)
            }}
          />
        )}
        {action === 'transfer' && (
          <div className="grid-fields">
            <CashSelect
              name="to"
              label="Tujuan"
              except={v.account}
              value={v.to}
              onValue={s => update('to', s)}
            />
            {amount('fee', 'Biaya transfer')}
          </div>
        )}
        {['expense', 'income'].includes(action) && (
          <Select label="Kategori" value={v.category} onValue={s => update('category', s)}>
            {state.categories
              .filter(c => c.type === action)
              .map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}
        {manual && (
          <Select
            label="Akun lawan"
            value={v.counter}
            onValue={s => update('counter', s)}
            hint="Pilih kas untuk pinjaman yang benar-benar mengubah saldo sekarang."
          >
            {state.accounts
              .filter(
                a =>
                  a.active &&
                  (a.cash ||
                    (v.type === 'ar'
                      ? a.id.startsWith('42')
                      : v.type === 'ap' && (a.id.startsWith('61') || a.id === '1401')))
              )
              .map(a => (
                <option key={a.id} value={a.id}>
                  {a.id} · {a.name}
                </option>
              ))}
          </Select>
        )}
        {bill && ['ap', 'loan'].includes(bill.type) && amount('interest', 'Bunga tambahan')}
        {manual && (
          <div className="grid-fields">
            {field('party', 'Nama pihak')}
            {field('due', 'Jatuh tempo', 'date')}
            {field('phone', 'Telepon (opsional)')}
            {field('reference', 'Referensi unik')}
          </div>
        )}
        {!manual && (
          <div className="grid-fields">
            {!bill && field('party', 'Pihak terkait (opsional)')}
            {field('reference', 'Referensi (opsional)')}
          </div>
        )}
        <Area label="Catatan" value={v.note} rows={2} onValue={s => update('note', s)} />
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}

export function AccountForm({ overlay }: { overlay: Overlay }) {
  const { state, transact } = useBook()
  const category = overlay.action === 'category'
  const account = state.accounts.find(a => a.id === overlay.id)
  const [name, setName] = useState(account?.name || '')
  const [type, setType] = useState(category ? 'expense' : account?.cash || 'cash')
  const [code, setCode] = useState('6199')
  const [active, setActive] = useState(account?.active !== false)
  const { problem, handle } = useProblem()
  return (
    <DialogBox
      title={category ? 'Tambah kategori' : account ? 'Ubah akun kas' : 'Tambah akun kas'}
      footer={<FormButtons />}
    >
      <form
        id="edit"
        className="stack"
        onSubmit={e => {
          e.preventDefault()
          void transact(
            category ? 'category' : 'account',
            category ? { type, account: code, name } : { id: account?.id, name, cash: type, active }
          ).catch(handle)
        }}
      >
        <Input label={category ? 'Nama kategori' : 'Nama akun'} value={name} onValue={setName} />
        <Select
          label="Jenis"
          value={type}
          onValue={v => {
            setType(v)
            setCode(v === 'income' ? '4299' : '6199')
          }}
        >
          {Object.entries(category ? { income: 'Pemasukan lain', expense: 'Pengeluaran' } : cashTypes).map(
            ([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            )
          )}
        </Select>
        {category ? (
          <Select label="Catat di akun" value={code} onValue={setCode}>
            {state.accounts
              .filter(a => a.id.startsWith(type === 'income' ? '42' : '61'))
              .map(a => (
                <option value={a.id} key={a.id}>
                  {a.id} · {a.name}
                </option>
              ))}
          </Select>
        ) : (
          <Toggle
            checked={active}
            onValue={setActive}
            label="Akun aktif"
            hint="Riwayat dan saldo akun nonaktif tetap tersedia."
          />
        )}
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}

type InitialStock = { itemId: string; qty: string; value: string }
type InitialBill = { type: string; party: string; amount: string; due: string }
export function OpeningDialog() {
  const { state, transact } = useBook()
  const [cash, setCash] = useState(
    state.accounts.filter(a => a.cash && a.active).map(a => ({ account: a.id, name: a.name, amount: '' }))
  )
  const [stocks, setStocks] = useState<InitialStock[]>([])
  const [bills, setBills] = useState<InitialBill[]>([])
  const [review, show] = useState(false)
  const { problem, handle, clear } = useProblem()
  const changeStock = (i: number, v: Partial<InitialStock>) =>
    setStocks(s => s.map((p, n) => (i === n ? { ...p, ...v } : p)))
  const changeBill = (i: number, v: Partial<InitialBill>) =>
    setBills(s => s.map((p, n) => (i === n ? { ...p, ...v } : p)))
  const valueCash = cash.reduce((n, x) => n + initAmount(x.amount), 0)
  const valueStock = stocks.reduce((n, x) => n + initAmount(x.value), 0)
  const ar = bills.reduce((n, x) => n + (x.type === 'ar' ? initAmount(x.amount) : 0), 0)
  const ap = bills.reduce((n, x) => n + (x.type !== 'ar' ? initAmount(x.amount) : 0), 0)
  const equity = valueCash + valueStock + ar - ap
  const choices = state.stocks.filter(s => s.active)
  return (
    <DialogBox
      title="Saldo awal"
      sub={'Per ' + shortDate(state.profile.start) + ' · Konfirmasi hanya satu kali'}
      wide
      footer={
        <FormButtons
          text={review ? 'Konfirmasi saldo awal' : 'Periksa saldo'}
          extra={
            review ? (
              <Button kind="quiet" onClick={() => show(false)}>
                Ubah
              </Button>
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
          if (!review) {
            show(true)
            clear()
            return
          }
          void transact('opening', { cash, stocks, bills }).catch(e => {
            show(false)
            handle(e)
          })
        }}
      >
        {!review ? (
          <>
            <Notice>Masukkan saldo sebelum transaksi pertama. Kosongkan bagian yang tidak digunakan.</Notice>
            <div className="form-block">
              <h3>Kas, bank, dan dompet digital</h3>
              <div className="grid-fields">
                {cash.map((c, i) => (
                  <Amount
                    key={c.account}
                    value={c.amount}
                    label={c.name}
                    onValue={amount => setCash(s => s.map((x, n) => (n === i ? { ...x, amount } : x)))}
                  />
                ))}
              </div>
            </div>
            <div className="form-block stack">
              <div className="section-heading">
                <h3>Persediaan</h3>
                <Button
                  kind="plain"
                  icon={Plus}
                  disabled={!choices.length || stocks.length >= choices.length}
                  onClick={() =>
                    setStocks([
                      ...stocks,
                      {
                        itemId: choices.find(s => !stocks.some(x => x.itemId === s.id))?.id || '',
                        qty: '',
                        value: ''
                      }
                    ])
                  }
                >
                  Tambah stok
                </Button>
              </div>
              {!choices.length && <small>Tambahkan bahan atau barang di katalog terlebih dahulu.</small>}
              {stocks.map((row, i) => (
                <div key={i} className="form-row">
                  <Select label="Item" value={row.itemId} onValue={itemId => changeStock(i, { itemId })}>
                    {choices.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.unit}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Jumlah"
                    inputMode="decimal"
                    value={row.qty}
                    onValue={qty => changeStock(i, { qty })}
                  />
                  <Amount
                    label="Nilai total"
                    value={row.value}
                    onValue={value => changeStock(i, { value })}
                  />
                  <IconButton
                    label="Hapus stok"
                    icon={Trash2}
                    onClick={() => setStocks(stocks.filter((_, n) => n !== i))}
                  />
                </div>
              ))}
            </div>
            <div className="form-block stack">
              <div className="section-heading">
                <h3>Utang dan piutang</h3>
                <Button
                  kind="plain"
                  icon={Plus}
                  onClick={() =>
                    setBills([...bills, { type: 'ar', due: state.profile.start, amount: '', party: '' }])
                  }
                >
                  Tambah tagihan
                </Button>
              </div>
              {bills.map((row, i) => (
                <div key={i} className="form-row">
                  <Select label="Jenis" value={row.type} onValue={type => changeBill(i, { type })}>
                    <option value="ar">Piutang</option>
                    <option value="ap">Utang</option>
                    <option value="loan">Pinjaman</option>
                  </Select>
                  <Input label="Nama pihak" value={row.party} onValue={party => changeBill(i, { party })} />
                  <Amount label="Nominal" value={row.amount} onValue={amount => changeBill(i, { amount })} />
                  <Input
                    label="Jatuh tempo"
                    type="date"
                    value={row.due}
                    onValue={due => changeBill(i, { due })}
                  />
                  <IconButton
                    label="Hapus tagihan"
                    icon={Trash2}
                    onClick={() => setBills(bills.filter((_, n) => n !== i))}
                  />
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <Notice tone="warn">
              Tinjau saldo ini sebelum konfirmasi. Koreksi memerlukan pembalikan dokumen.
            </Notice>
            <dl className="summary-lines plain">
              <div>
                <dt>Kas dan bank</dt>
                <dd>{rp(valueCash)}</dd>
              </div>
              <div>
                <dt>Persediaan</dt>
                <dd>{rp(valueStock)}</dd>
              </div>
              <div>
                <dt>Piutang</dt>
                <dd>{rp(ar)}</dd>
              </div>
              <div>
                <dt>Utang dan pinjaman</dt>
                <dd>{rp(ap)}</dd>
              </div>
            </dl>
          </>
        )}
        <div className="amount-banner">
          <div>
            <b>Ekuitas awal</b>
            <small>Aset dikurangi kewajiban</small>
          </div>
          <strong>{rp(equity)}</strong>
        </div>
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}
