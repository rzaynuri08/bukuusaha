import React, { Component, useCallback, useEffect, useRef, useState } from 'react'
import type { ErrorInfo } from 'react'
import { createPortal } from 'react-dom'
import {
  LayoutDashboard,
  ShoppingBag,
  ReceiptText,
  ClipboardList,
  Boxes,
  PackageOpen,
  Layers3,
  ChartNoAxesCombined,
  Settings2,
  Wallet,
  ArrowLeftRight,
  Search,
  PanelLeft,
  CheckCircle2,
  X,
  AlertCircle,
  HardDrive,
  ChevronRight,
  Box,
  ShoppingCart,
  ArrowRight
} from 'lucide-react'
import icon from '../../assets/icon.svg'
import illustration from './studio.svg'
import { today } from '../domain/numbers.mjs'
import { kinds } from '../domain/pricing.mjs'
import { labels } from '../domain/accounts.mjs'
import { Context, read, unwrap, useBook, useData, useDelayed, useProblem } from './hooks'
import { Button, DialogBox, Empty, IconButton, Input, Loading, Notice, Toggle } from './atoms'
import type { AppContext, Bag, Children, NavItem, Overlay, Page, State } from './model'
import { errorText, findText, initials, rp, shortDate, stamp, titleFor } from './format'
import { Dashboard } from './Dashboard'
import { Editor } from './Editor'
import { Catalog, ItemForm, ImportDialog, Inventory, CountDialog } from './Catalog'
import { Documents, JobQueue, DetailDialog, JobAction } from './Documents'
import { Cash, Bills, FinanceForm, OpeningDialog, AccountForm } from './Finance'
import { Reports, Settings, RestoreDialog, AuditDetail } from './Settings'

const groups: { label: string; entries: NavItem[] }[] = [
  { label: '', entries: [{ key: 'home', title: 'Dashboard', icon: LayoutDashboard }] },
  {
    label: 'Operasional',
    entries: [
      { key: 'sales', title: 'Penjualan', icon: ReceiptText },
      { key: 'jobs', title: 'Pesanan', icon: ClipboardList },
      { key: 'production', title: 'Produksi', icon: Layers3 },
      { key: 'buy', title: 'Pembelian', icon: ShoppingBag },
      { key: 'catalog', title: 'Produk & jasa', icon: PackageOpen },
      { key: 'inventory', title: 'Persediaan', icon: Boxes }
    ]
  },
  {
    label: 'Keuangan',
    entries: [
      { key: 'cash', title: 'Kas & bank', icon: Wallet },
      { key: 'bills', title: 'Utang & piutang', icon: ArrowLeftRight },
      { key: 'reports', title: 'Laporan', icon: ChartNoAxesCombined }
    ]
  }
]
const pages = groups.flatMap(g => g.entries).concat([{ key: 'prefs', title: 'Pengaturan', icon: Settings2 }])
function Brand() {
  return (
    <div className="brand">
      <img src={icon} alt="" />
      <strong>
        Buku<span>Usaha</span>
      </strong>
    </div>
  )
}

export function Welcome() {
  const { state, transact, busy, open } = useBook()
  const [name, setName] = useState('')
  const [start, setStart] = useState(today())
  const [starter, setStarter] = useState(true)
  const { problem, handle, invalid } = useProblem()
  return (
    <main className="welcome">
      <div className="intro-shell">
        <section className="intro-visual">
          <Brand />
          <div className="intro-copy">
            <img src={illustration} alt="Mesin cetak, contoh warna, dan hasil cetak" />
            <h2>
              Cetak, desain, dan pembukuan
              <br />
              dalam satu tempat.
            </h2>
            <p>Ikuti pesanan dari uang muka hingga pelunasan, pantau stok bahan, dan lihat laba usaha.</p>
          </div>
          <div className="offline">
            <HardDrive size={16} /> Data tersimpan di komputer ini
          </div>
        </section>
        <section className="intro-form">
          <form
            noValidate
            onSubmit={e => {
              e.preventDefault()
              void transact(
                'init',
                { name, start, starter },
                { message: 'Pembukuan berhasil dibuat.' }
              ).catch(handle)
            }}
          >
            <div>
              <div className="eyebrow">Mulai pembukuan</div>
              <h1>Selamat datang</h1>
              <p>Isi identitas usaha untuk mulai mencatat transaksi.</p>
            </div>
            <Input
              name="Nama usaha"
              autoFocus
              label="Nama usaha"
              placeholder="Contoh: Studio Cetak Kita"
              value={name}
              maxLength={140}
              onValue={setName}
              error={invalid('Nama usaha')}
            />
            <Input
              name="Tanggal awal"
              label="Tanggal awal pembukuan"
              type="date"
              max={today()}
              value={start}
              onValue={setStart}
              error={invalid('Tanggal awal')}
            />
            <Toggle
              checked={starter}
              onValue={setStarter}
              label="Gunakan katalog awal"
              hint="8 contoh produk dan bahan dengan harga yang bisa diubah. Stok dan transaksi tetap kosong."
            />
            {problem.message && !['Tanggal awal', 'Nama usaha'].includes(problem.field) && (
              <Notice tone="bad">{problem.message}</Notice>
            )}
            <Button type="submit" kind="primary" className="large" disabled={busy}>
              Buat pembukuan <ArrowRight size={18} />
            </Button>
            <div className="or">
              <span>atau</span>
            </div>
            <Button icon={HardDrive} disabled={busy} onClick={() => open({ kind: 'restore' })}>
              Pulihkan cadangan
            </Button>
          </form>
          <small className="version">BukuUsaha v{state.version}</small>
        </section>
      </div>
    </main>
  )
}

export function Navigation({ compact, toggle }: { compact: boolean; toggle: () => void }) {
  const { state, page, go, open } = useBook()
  const p = state.profile
  return (
    <>
      <aside className="rail">
        <Brand />
        <nav aria-label="Menu utama">
          {groups.map(group => (
            <div className="nav-group" key={group.label}>
              {group.label && <div className="group-title">{group.label}</div>}
              {group.entries.map(({ key, title, icon: Icon }) => (
                <button
                  key={key}
                  className={key === page ? 'selected' : ''}
                  aria-label={title}
                  title={title}
                  aria-current={key === page ? 'page' : undefined}
                  onClick={() => go(key)}
                >
                  <Icon size={18} />
                  <span>{title}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="nav-end">
          <button
            aria-label="Pengaturan"
            title="Pengaturan"
            className={page === 'prefs' ? 'selected' : ''}
            onClick={() => go('prefs')}
          >
            <Settings2 size={18} />
            <span>Pengaturan</span>
          </button>
          <button className="business" title={p.name} onClick={() => go('prefs', { tab: 'profile' })}>
            {state.logo ? (
              <img src={state.logo} alt="" />
            ) : (
              <span className="avatar">{initials(p.name)}</span>
            )}
            <span className="business-name">
              <b>{p.name}</b>
              <small>{p.owner || 'Pemilik usaha'}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
      <header className="topbar">
        <IconButton
          label={compact ? 'Perluas navigasi' : 'Ringkas navigasi'}
          icon={PanelLeft}
          onClick={toggle}
        />
        <div className="v-line" />
        <button className="global-find" onClick={() => open({ kind: 'find' })}>
          <Search size={17} />
          <span>Cari transaksi atau produk…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="grow" />
        <button
          className={'storage-state ' + (state.backupError ? 'fault' : '')}
          onClick={() => go('prefs', { tab: 'backup' })}
          title={state.backupError || 'Cadangan terakhir · ' + stamp(state.lastBackup?.at)}
        >
          <span className="dot" />
          {state.backupError ? 'Cadangan gagal' : 'Mode offline'}
        </button>
        <div className="v-line" />
        <div className="top-date">
          {new Date().toLocaleDateString('id-ID', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          })}
        </div>
      </header>
    </>
  )
}

function Finder() {
  const { state, open, go, detail } = useBook()
  const [query, set] = useState('')
  const q = useDelayed(query.trim())
  const { data } = useData('docs', { query: q, limit: 6 }, !!q)
  const docs = data?.list || []
  const items = q ? state.items.filter(p => findText(q, p.code, p.name, p.barcode)).slice(0, 6) : []
  const links = pages.filter(p => findText(q, p.title)).slice(0, 5)
  return (
    <DialogBox title="Cari di BukuUsaha">
      <div className="search large-find">
        <Search size={18} />
        <input
          data-focus
          placeholder="Nomor, pihak, nama produk, atau menu"
          value={query}
          onChange={e => set(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') document.querySelector<HTMLButtonElement>('.finder button')?.click()
          }}
        />
      </div>
      <div className="finder">
        {!q && (
          <>
            <button onClick={() => open({ kind: 'editor', mode: 'sale' })}>
              <ShoppingCart size={18} />
              Penjualan langsung <kbd>F2</kbd>
            </button>
            <button onClick={() => open({ kind: 'editor', mode: 'order' })}>
              <ClipboardList size={18} />
              Pesanan baru
            </button>
            <button onClick={() => open({ kind: 'editor', mode: 'purchase' })}>
              <ShoppingBag size={18} />
              Pembelian baru
            </button>
          </>
        )}
        {!!q &&
          docs.map(d => (
            <button key={d.id} onClick={() => detail(d.id)}>
              <ReceiptText size={18} />
              <span>
                {d.no} · {d.party || d.lines[0]?.name || titleFor(labels, d.type)}
                <small>{shortDate(d.date)}</small>
              </span>
              <b>{rp(d.total)}</b>
            </button>
          ))}
        {items.map(p => (
          <button key={p.id} onClick={() => open({ kind: 'item', id: p.id })}>
            <Box size={18} />
            <span>
              {p.name}
              <small>
                {p.code} · {kinds[p.kind]}
              </small>
            </span>
            <b>{rp(p.rate)}</b>
          </button>
        ))}
        {links.map(p => (
          <button key={p.key} onClick={() => go(p.key)}>
            <p.icon size={18} />
            {p.title}
            <ChevronRight size={15} />
          </button>
        ))}
        {q && !links.length && !docs.length && !items.length && (
          <Empty title="Tidak ada hasil" text="Coba nama atau nomor lain." small />
        )}
      </div>
    </DialogBox>
  )
}

export function Panel({ overlay }: { overlay: Overlay }) {
  const { kind } = overlay
  switch (kind) {
    case 'find':
      return <Finder />
    case 'editor':
      return <Editor overlay={overlay} />
    case 'item':
      return <ItemForm overlay={overlay} />
    case 'import':
      return <ImportDialog />
    case 'opening':
      return <OpeningDialog />
    case 'count':
      return <CountDialog overlay={overlay} />
    case 'finance':
      return <FinanceForm overlay={overlay} />
    case 'account':
      return <AccountForm overlay={overlay} />
    case 'detail':
      return <DetailDialog id={overlay.id!} />
    case 'action':
      return <JobAction overlay={overlay} />
    case 'restore':
      return <RestoreDialog />
    case 'audit':
      return <AuditDetail overlay={overlay} />
    default:
      return null
  }
}
export function Content({ page }: { page: Page }) {
  switch (page) {
    case 'home':
      return <Dashboard />
    case 'sales':
      return <Documents mode="sale" />
    case 'jobs':
      return <Documents mode="order" />
    case 'buy':
      return <Documents mode="purchase" />
    case 'production':
      return <JobQueue />
    case 'catalog':
      return <Catalog />
    case 'inventory':
      return <Inventory />
    case 'cash':
      return <Cash />
    case 'bills':
      return <Bills />
    case 'reports':
      return <Reports />
    case 'prefs':
      return <Settings />
  }
}

export function App() {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [page, setPage] = useState<Page>('home')
  const [params, setParams] = useState<Bag>({})
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [compact, setCompact] = useState(() => localStorage.getItem('compact') === '1')
  const [stack, setStack] = useState<Overlay[]>([])
  const [notice, notify] = useState<{ text: string; kind: 'ok' | 'error' }>()
  const pending = useRef(false)
  const main = useRef<HTMLElement>(null)
  const close = useCallback(() => setStack([]), [])
  const open = useCallback((overlay: Overlay) => setStack([overlay]), [])
  const message = useCallback((text: string, kind: 'error' | 'ok' = 'ok') => notify({ text, kind }), [])
  const refresh = useCallback(async () => {
    const data = await read('start')
    setState(data)
    setTick(n => n + 1)
    setError('')
  }, [])
  const go = useCallback(
    (to: Page, options: Bag = {}) => {
      setPage(to)
      setParams(options)
      close()
      main.current?.scrollTo({ top: 0 })
    },
    [close]
  )
  useEffect(() => {
    void refresh().catch(e => setError(errorText(e)))
    return window.buku.onBackup(status => {
      if (!status.ok) message(status.message || 'Cadangan gagal.', 'error')
      void refresh().catch(e => message(errorText(e), 'error'))
    })
  }, [refresh, message])
  useEffect(() => {
    const timer = setTimeout(() => notify(undefined), notice?.kind === 'error' ? 8000 : 3800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    const hot = (event: KeyboardEvent) => {
      if (!state?.profile || busy || stack.length) return
      if (event.key === 'F2') {
        event.preventDefault()
        open({ kind: 'editor', mode: 'sale' })
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        open({ kind: 'find' })
      }
    }
    window.addEventListener('keydown', hot)
    return () => window.removeEventListener('keydown', hot)
  }, [state, busy, stack, open])
  async function run<T>(job: () => Promise<T>) {
    if (pending.current) throw Error('Tunggu proses sebelumnya selesai.')
    pending.current = true
    setBusy(true)
    try {
      return await job()
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  const detail = (id: string) => open({ kind: 'detail', id })
  const transact: AppContext['transact'] = async (action, data, options = {}) =>
    run(async () => {
      const result = await unwrap(window.buku.submit({ id: options.id || crypto.randomUUID(), action, data }))
      if (options.detail && result.docId) detail(result.docId)
      else if (!options.stay) close()
      try {
        await refresh()
        message(
          options.message ||
            (result.no ? result.no + ' tersimpan' : 'Data tersimpan') +
              (result.change ? ' · Kembalian ' + rp(result.change) : '.')
        )
      } catch {
        message('Transaksi tersimpan. Muat ulang tampilan untuk melihat perubahan.', 'error')
      }
      return result
    })
  if (!state)
    return (
      <div className="splash">
        <Brand />
        <Loading error={error} />
        {error && <Button onClick={() => void refresh()}>Coba lagi</Button>}
      </div>
    )
  const overlay = stack.at(-1)
  const ctx: AppContext = {
    state,
    page,
    tick,
    busy,
    params,
    heading: pages.find(p => p.key === page)!.title,
    go,
    open,
    close,
    next: o => setStack(v => [...v, o]),
    back: () => setStack(v => v.slice(0, -1)),
    detail,
    message,
    refresh,
    transact,
    run
  }
  const toast = notice ? (
    <div className={'toast ' + notice.kind} role={notice.kind === 'error' ? 'alert' : 'status'}>
      {notice.kind === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
      <span>{notice.text}</span>
      <IconButton label="Tutup pemberitahuan" icon={X} onClick={() => notify(undefined)} />
    </div>
  ) : null
  return (
    <Context.Provider value={ctx}>
      {state.profile ? (
        <div className={'layout ' + (compact ? 'compact' : '')}>
          <Navigation
            compact={compact}
            toggle={() => {
              localStorage.setItem('compact', compact ? '0' : '1')
              setCompact(!compact)
            }}
          />
          <main className="main" ref={main} key={page + JSON.stringify(params)}>
            <Content page={page} />
          </main>
        </div>
      ) : (
        <Welcome />
      )}
      {overlay && <Panel key={overlay.kind + stack.length + (overlay.id || '')} overlay={overlay} />}
      {toast && <Toast value={toast} modal={!!overlay} />}
    </Context.Provider>
  )
}

function Toast({ value, modal }: { value: React.ReactElement; modal: boolean }) {
  const [node, set] = useState<Element | null>(null)
  useEffect(() => {
    set(modal ? document.querySelector('dialog[open]') : null)
  }, [modal, value])
  return node && node.isConnected ? createPortal(value, node) : value
}

export class Guard extends Component<Children, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(e: Error) {
    return { error: e.message }
  }
  componentDidCatch(e: Error, info: ErrorInfo) {
    console.error(e, info)
  }
  render() {
    if (this.state.error)
      return (
        <div className="splash">
          <Brand />
          <Notice tone="bad">Tampilan tidak dapat dimuat. {this.state.error}</Notice>
          <Button onClick={() => location.reload()}>Muat ulang</Button>
        </div>
      )
    return this.props.children
  }
}
