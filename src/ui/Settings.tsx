import { useState } from 'react'
import {
  BookOpenCheck,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  ImagePlus,
  LockKeyhole,
  RotateCcw,
  Save,
  ShieldCheck,
  Plus,
  Pencil,
  Wallet
} from 'lucide-react'
import { reportTitles } from '../domain/reports.mjs'
import { labels, stageNames } from '../domain/accounts.mjs'
import { today } from '../domain/numbers.mjs'
import {
  Area,
  Badge,
  Button,
  Card,
  DialogBox,
  Input,
  Loading,
  Notice,
  Outputs,
  Pager,
  Period,
  SearchBox,
  Table,
  Tabs,
  Title,
  Toggle,
  LinkDoc
} from './atoms'
import { useBook, useProblem, useTask, unwrap, useData, useDelayed } from './hooks'
import { bytes, fullDate, period, rp, shortDate, stamp, titleFor } from './format'
import type { Backup, Overlay, Preferences, Restore, Range } from './model'

const position = ['balance', 'inventory', 'bills', 'age']
export function Reports() {
  const { state, params } = useBook()
  const task = useTask()
  const [type, select] = useState(String(params.type || 'profit'))
  const [dates, setDates] = useState<Range>(
    params.from && params.until ? { from: String(params.from), until: String(params.until) } : period()
  )
  const [query, search] = useState(''),
    [account, setAccount] = useState(String(params.account || '')),
    [itemId, setItem] = useState(String(params.itemId || ''))
  const [category, setCategory] = useState(''),
    [status, setStatus] = useState('')
  const [offset, move] = useState(0)
  const delayed = useDelayed(query, 200)
  const filters = { type, ...dates, query: delayed, account, itemId, category, status }
  const { data: r, loading, error } = useData('report', filters)
  const [checking, check] = useState(false)
  const result = useData('check', { until: dates.until }, checking)
  const hasProduct = ['sales', 'purchases', 'inventory', 'moves', 'best', 'waste'].includes(type)
  const hasAccount = ['cash', 'journal', 'ledger'].includes(type)
  const hasStatus = ['jobs', 'purchases', 'sales', 'bills', 'design', 'age'].includes(type)
  function linkedValue(id: string, value: string | number) {
    if (id.startsWith('product:'))
      return (
        <button
          className="doc-link"
          title="Buka penjualan item"
          onClick={() => {
            change('sales')
            setItem(id.slice(8))
          }}
        >
          {value}
        </button>
      )
    if (id.startsWith('account:'))
      return (
        <button
          className="doc-link"
          title="Buka buku besar"
          onClick={() => {
            change('ledger')
            setAccount(id.slice(8))
          }}
        >
          {value}
        </button>
      )
    if (id.startsWith('stock:'))
      return (
        <button
          className="doc-link"
          title="Buka kartu stok"
          onClick={() => {
            change('moves')
            setItem(id.slice(6))
          }}
        >
          {value}
        </button>
      )
    return <LinkDoc id={id}>{value}</LinkDoc>
  }
  function change(next: string) {
    select(next)
    search('')
    move(0)
    setAccount('')
    setItem('')
    setCategory('')
    setStatus('')
    check(false)
  }
  const update = (fn: (s: string) => void) => (s: string) => {
    move(0)
    fn(s)
  }
  const download = (format: string) =>
    task(() => unwrap(window.buku.export({ format, report: filters })), 'Laporan disimpan.')
  const statuses =
    type === 'age'
      ? ['Belum dibayar', 'Sebagian']
      : type === 'bills'
        ? ['Belum dibayar', 'Sebagian', 'Lunas']
        : ['Belum dibayar', 'Sebagian', 'Lunas', 'DP']
  const totals = [
    'Penjualan bersih',
    'Laba kotor',
    'Total HPP',
    'Total beban',
    'Laba sebelum pajak',
    'Total aset',
    'Total ekuitas',
    'Total kewajiban',
    'Kewajiban + ekuitas',
    'Ekuitas awal periode',
    'Ekuitas akhir periode',
    'Saldo awal',
    'Saldo akhir',
    'Perubahan bersih'
  ]
  return (
    <div className="page">
      <Title name="Laporan" subtitle="Seluruh angka berasal dari dokumen yang sudah dikonfirmasi.">
        <Period
          initial={params.from ? 'Tanggal khusus' : 'Bulan ini'}
          value={dates}
          set={v => {
            setDates(v)
            move(0)
          }}
        />
      </Title>
      <div className="report-shell">
        <div className="report-nav card">
          {Object.entries(reportTitles).map(([k, label]) => (
            <button
              key={k}
              aria-current={type === k ? 'page' : undefined}
              className={k === type ? 'selected' : ''}
              onClick={() => change(k)}
            >
              {label}
              {k === type && <ChevronRight size={15} />}
            </button>
          ))}
        </div>
        <div className="stack report-view">
          <Card
            className="table-card"
            title={titleFor(reportTitles, type)}
            sub={
              position.includes(type)
                ? 'Posisi per ' + fullDate(dates.until)
                : shortDate(dates.from) + ' – ' + shortDate(dates.until)
            }
            action={
              !loading &&
              !error &&
              query === delayed && (
                <div className="action-row">
                  <Button icon={FileSpreadsheet} onClick={() => download('xlsx')}>
                    Excel
                  </Button>
                  <Button icon={Download} onClick={() => download('csv')}>
                    CSV
                  </Button>
                  <Outputs options={{ report: filters }} />
                </div>
              )
            }
          >
            {!['profit', 'balance', 'equity'].includes(type) && (
              <div className="filters">
                {type !== 'cash' && (
                  <SearchBox value={query} set={update(search)} placeholder="Cari di laporan…" />
                )}
                {hasProduct && (
                  <select aria-label="Item" value={itemId} onChange={e => update(setItem)(e.target.value)}>
                    <option value="">Semua item</option>
                    {state.items.map(i => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                )}
                {hasProduct && type !== 'moves' && (
                  <select
                    aria-label="Kategori"
                    value={category}
                    onChange={e => update(setCategory)(e.target.value)}
                  >
                    <option value="">Semua kategori</option>
                    {Array.from(new Set(state.items.map(i => i.category).filter(Boolean))).map(s => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
                {hasAccount && (
                  <select
                    aria-label="Akun"
                    value={account}
                    onChange={e => update(setAccount)(e.target.value)}
                  >
                    <option value="">Semua akun</option>
                    {state.accounts
                      .filter(a => type !== 'cash' || a.cash)
                      .map(a => (
                        <option value={a.id} key={a.id}>
                          {a.id} · {a.name}
                        </option>
                      ))}
                  </select>
                )}
                {hasStatus && (
                  <select
                    aria-label="Status"
                    value={status}
                    onChange={e => update(setStatus)(e.target.value)}
                  >
                    <option value="">Semua status</option>
                    {statuses.map(s => (
                      <option key={s}>{s}</option>
                    ))}
                    {['jobs', 'purchases', 'design'].includes(type) &&
                      Object.entries(stageNames).map(([k, s]) => (
                        <option key={k} value={k}>
                          {s}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            )}
            {error || !r || loading ? (
              <Loading error={error} />
            ) : (
              <>
                <Table
                  heads={r.columns}
                  nums={[...r.money, ...r.numbers]}
                  empty={!r.rows.length}
                  emptyText="Tidak ada data untuk filter dan periode ini."
                >
                  {r.rows.slice(offset, offset + 75).map((row, k) => {
                    const id = r.links[offset + k]
                    return (
                      <tr key={k} className={row.some(v => totals.includes(String(v))) ? 'report-total' : ''}>
                        {row.map((v, i) => {
                          const num = r.money.includes(i) || r.numbers.includes(i)
                          const value = typeof v === 'number' && r.money.includes(i) ? rp(v) : (v ?? '—')
                          const ref =
                            id &&
                            i ===
                              (['sales', 'purchases', 'bills', 'moves', 'waste', 'age'].includes(type)
                                ? 1
                                : ['ledger', 'journal'].includes(type)
                                  ? 2
                                  : 0)
                          return (
                            <td
                              key={i}
                              className={
                                (num ? 'num ' : '') + (num && typeof v === 'number' && v < 0 ? 'red' : '')
                              }
                            >
                              {ref ? linkedValue(id, value) : value}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </Table>
                <div className="table-foot">
                  <small>{r.rows.length} baris · Ekspor mencakup seluruh hasil filter</small>
                  <Pager offset={offset} size={75} set={move} more={r.rows.length > offset + 75} />
                </div>
              </>
            )}
          </Card>
          {['profit', 'cash', 'balance', 'equity'].includes(type) && (
            <div className="tool-row">
              <Button
                icon={BookOpenCheck}
                onClick={() => {
                  change('journal')
                }}
              >
                Buka jurnal periode ini
              </Button>
              <Button icon={ShieldCheck} onClick={() => check(!checking)}>
                {checking ? 'Tutup pemeriksaan' : 'Periksa rekonsiliasi'}
              </Button>
            </div>
          )}
          {checking &&
            (result.data ? (
              <Notice tone={result.data.ok ? 'good' : 'bad'}>
                {result.data.ok
                  ? 'Neraca, jurnal, stok, uang muka, biaya pekerjaan, dan tagihan cocok.'
                  : JSON.stringify(result.data.checks)}
              </Notice>
            ) : (
              <Loading error={result.error} />
            ))}
          {['sales', 'purchases'].includes(type) && (
            <small>
              Mutasi mengikuti tanggal kejadian. Pembayaran dan sisa per akhir periode ditampilkan sekali per
              dokumen.
            </small>
          )}
        </div>
      </div>
    </div>
  )
}

function ProfileSettings() {
  const { state, transact, open, refresh, busy } = useBook()
  const [form, set] = useState({ ...state.profile })
  const task = useTask()
  const { handle, problem } = useProblem()
  return (
    <div className="settings-pair">
      <Card title="Profil usaha" sub="Identitas ini muncul di bukti transaksi.">
        <form
          className="stack card-body"
          noValidate
          onSubmit={e => {
            e.preventDefault()
            void transact('profile', form, { message: 'Profil diperbarui.' }).catch(handle)
          }}
        >
          <div className="action-row">
            {state.logo ? (
              <img className="thumb big" src={state.logo} alt="Logo usaha" />
            ) : (
              <div className="image-holder">
                <ImagePlus size={22} />
              </div>
            )}
            <Button
              onClick={() =>
                task(async () => {
                  const result = await unwrap(window.buku.attach({ target: 'profile', scope: 'logo' }))
                  if (result) await refresh()
                  return result
                }, 'Logo disimpan.')
              }
            >
              Pilih logo PNG / JPG
            </Button>
          </div>
          <Input label="Nama usaha" value={form.name} onValue={name => set({ ...form, name })} />
          <div className="grid-fields">
            <Input label="Nama pemilik" value={form.owner} onValue={owner => set({ ...form, owner })} />
            <Input label="Telepon" value={form.phone} onValue={phone => set({ ...form, phone })} />
          </div>
          <Area label="Alamat" value={form.address} onValue={address => set({ ...form, address })} />
          <Notice tone="bad">{problem.message}</Notice>
          <div className="action-row">
            <Button type="submit" kind="primary" icon={Save} disabled={busy}>
              Simpan profil
            </Button>
          </div>
        </form>
      </Card>
      <div className="stack">
        <Card title="Pembukuan" sub={'Dimulai ' + fullDate(state.profile.start)}>
          <div className="card-body stack">
            <p>Masukkan saldo kas, stok, utang, dan piutang pada saat pembukuan dimulai.</p>
            <Button
              onClick={() =>
                state.profile.opening
                  ? open({ kind: 'detail', id: state.profile.opening })
                  : open({ kind: 'opening' })
              }
              icon={BookOpenCheck}
            >
              {state.profile.opening ? 'Lihat saldo awal' : 'Isi saldo awal'}
            </Button>
          </div>
        </Card>
        <Card title="Pintasan keyboard">
          <dl className="summary-lines">
            {[
              ['Cari transaksi dan item', 'Ctrl K'],
              ['Penjualan langsung', 'F2'],
              ['Cari item di formulir', 'F3'],
              ['Konfirmasi transaksi', 'F8'],
              ['Tutup dialog', 'Esc']
            ].map(([label, key]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  <kbd>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  )
}

function Accounts() {
  const { state, open } = useBook()
  return (
    <div className="settings-pair">
      <Card
        className="list-card"
        title="Kas, bank, dan dompet"
        action={
          <Button icon={Plus} onClick={() => open({ kind: 'account' })}>
            Tambah
          </Button>
        }
      >
        <div className="line-list">
          {state.accounts
            .filter(a => a.cash)
            .map(a => (
              <button key={a.id} onClick={() => open({ kind: 'account', id: a.id })}>
                <Wallet size={18} />
                <span className="line-title">
                  <b>{a.name}</b>
                  <small>
                    {a.id} · {a.active ? 'Aktif' : 'Nonaktif'}
                  </small>
                </span>
                <b>{rp(a.balance)}</b>
                <Pencil size={15} />
              </button>
            ))}
        </div>
      </Card>
      <Card
        className="table-card"
        title="Kategori kas"
        action={
          <Button icon={Plus} onClick={() => open({ kind: 'account', action: 'category' })}>
            Tambah
          </Button>
        }
      >
        <Table heads={['Nama', 'Jenis', 'Akun']}>
          {state.categories.map(c => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{c.type === 'income' ? 'Masuk' : 'Keluar'}</td>
              <td>{c.account}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

function BackupSettings({ info }: { info: Backup }) {
  const { state, refresh, open, busy } = useBook()
  const [prefs, set] = useState<Preferences>(info.prefs)
  const [jobs, include] = useState(info.prefs.jobs)
  const [recent, setRecent] = useState('')
  const task = useTask()
  const { estimate } = info
  const types: Record<string, string> = {
    manual: 'Manual',
    auto: 'Otomatis',
    safety: 'Pengaman',
    restore: 'Pemulihan'
  }
  const manual = (choose: boolean) =>
    task(async () => {
      const result = await unwrap(window.buku.backup({ choose, jobs })).finally(refresh)
      if (result)
        setRecent(
          'Cadangan tersimpan di ' +
            result.path +
            '. Lampiran tidak disertakan: ' +
            result.omitted.length +
            '.'
        )
      return result
    })
  return (
    <div className="stack">
      <div className="settings-pair">
        <Card title="Pencadangan lokal" sub={'Terakhir berhasil · ' + stamp(state.lastBackup?.at)}>
          <div className="card-body stack">
            <div className="storage-block">
              <HardDrive size={20} />
              <span>
                <b>Lokasi tujuan</b>
                <small>{info.folder}</small>
              </span>
              <Button
                icon={FolderOpen}
                onClick={() =>
                  task(async () => {
                    const r = await unwrap(window.buku.destination())
                    if (r) await refresh()
                    return r
                  })
                }
              >
                Ubah
              </Button>
            </div>
            <Toggle
              label="Cadangan otomatis harian"
              checked={prefs.automatic}
              onValue={automatic => set({ ...prefs, automatic })}
              hint="Jadwal yang terlewat dijalankan saat aplikasi dibuka."
            />
            <Toggle
              label="Cadangkan juga ketika keluar"
              checked={prefs.onClose}
              onValue={onClose => set({ ...prefs, onClose })}
            />
            <Toggle
              label="Kompres arsip .bku"
              checked={prefs.compressed}
              onValue={compressed => set({ ...prefs, compressed })}
            />
            <Toggle
              label="Sertakan file pekerjaan saat otomatis"
              checked={prefs.jobs}
              onValue={jobs => set({ ...prefs, jobs })}
            />
            <Input
              label="Jumlah cadangan otomatis yang disimpan"
              type="number"
              min={1}
              max={365}
              value={prefs.keep || ''}
              onValue={s => set({ ...prefs, keep: Number(s) })}
              hint="Cadangan manual tidak dihapus oleh retensi."
            />
            <Button
              icon={Save}
              disabled={busy}
              onClick={() =>
                task(async () => {
                  const options = await unwrap(window.buku.preferences(prefs))
                  set(options)
                  await refresh()
                  return options
                }, 'Preferensi disimpan.')
              }
            >
              Simpan preferensi
            </Button>
          </div>
        </Card>
        <div className="stack">
          <Card title="Buat cadangan sekarang">
            <div className="stack card-body">
              <p>
                Database, pengaturan, logo, gambar produk, dan bukti transaksi disertakan. Simpan salinan di
                perangkat lain secara berkala.
              </p>
              <Toggle
                label="Sertakan file pekerjaan"
                checked={jobs}
                onValue={include}
                hint={
                  estimate.count +
                  ' file · ' +
                  bytes(estimate.bytes) +
                  ' · ' +
                  estimate.linked +
                  ' tautan · ' +
                  estimate.missing +
                  ' hilang'
                }
              />
              <Button kind="primary" icon={Database} disabled={busy} onClick={() => manual(false)}>
                {busy ? 'Memproses…' : 'Cadangkan sekarang'}
              </Button>
              <Button icon={FolderOpen} disabled={busy} onClick={() => manual(true)}>
                Pilih folder lain…
              </Button>
              <Notice tone="good">{recent}</Notice>
              <Notice tone="bad">{state.backupError}</Notice>
            </div>
          </Card>
          <Card title="Pulihkan data">
            <div className="stack card-body">
              <p>
                Arsip diperiksa dan data saat ini dicadangkan sebelum diganti. File .bku belum dienkripsi.
              </p>
              <Button icon={RotateCcw} disabled={busy} onClick={() => open({ kind: 'restore' })}>
                Pulihkan cadangan
              </Button>
              <small className="break">Lokasi data aktif · {info.path}</small>
            </div>
          </Card>
        </div>
      </div>
      <Card title="Riwayat cadangan" className="table-card">
        <Table heads={['Waktu', 'Jenis', 'Keterangan', 'Status']} empty={!info.logs.length}>
          {info.logs.map(l => (
            <tr key={l.id}>
              <td>{stamp(l.at)}</td>
              <td>{types[l.kind]}</td>
              <td className="break">
                {l.path}
                <small>{l.message}</small>
              </td>
              <td>
                <Badge tone={l.ok ? 'green' : 'red'}>{l.ok ? 'Berhasil' : 'Gagal'}</Badge>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

export function RestoreDialog() {
  const { state, close, go, message, refresh, busy, run } = useBook()
  const [data, set] = useState<Restore>()
  const [agreed, accept] = useState(false)
  const { handle, problem, clear } = useProblem()
  function pick() {
    accept(false)
    clear()
    void run(async () => {
      const p = await unwrap(window.buku.previewRestore())
      if (p) set(p)
    }).catch(e => {
      set(undefined)
      handle(e)
    })
  }
  function cancel() {
    void unwrap(window.buku.cancelRestore()).catch(() => {})
    close()
  }
  function restore() {
    if (!data || !agreed) return
    void run(async () => {
      const result = await unwrap(window.buku.restore(data.token))
      await refresh()
      go('home')
      message(
        'Pembukuan ' +
          result.company +
          ' dipulihkan.' +
          (result.safety ? ' Cadangan pengaman di ' + result.safety : '')
      )
    }).catch(handle)
  }
  return (
    <DialogBox
      title="Pulihkan cadangan"
      sub="Berkas asli tidak akan diubah."
      onClose={cancel}
      footer={
        <>
          <Button onClick={cancel} disabled={busy}>
            Batal
          </Button>
          <Button disabled={!agreed || busy} kind="primary" icon={RotateCcw} onClick={restore}>
            {busy ? 'Memeriksa…' : 'Pulihkan sekarang'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Notice>
          Gunakan arsip .bku dari perangkat yang Anda percayai. Pemulihan mengganti seluruh data aktif.
        </Notice>
        <Button icon={FolderOpen} onClick={pick} disabled={busy}>
          Pilih arsip .bku
        </Button>
        {data && (
          <>
            <dl className="summary-lines plain">
              <div>
                <dt>Usaha</dt>
                <dd>{data.company}</dd>
              </div>
              <div>
                <dt>Waktu cadangan</dt>
                <dd>{stamp(data.created)}</dd>
              </div>
              <div>
                <dt>Versi aplikasi</dt>
                <dd>{data.appVersion}</dd>
              </div>
              <div>
                <dt>Lampiran</dt>
                <dd>{data.files}</dd>
              </div>
            </dl>
            {!!data.omitted.length && (
              <details>
                <summary>{data.omitted.length} lampiran tidak tersedia</summary>
                {data.omitted.map((f, i) => (
                  <p key={i}>
                    {f.name} · {f.status === 'missing' ? 'Hilang' : 'Dikecualikan'}
                  </p>
                ))}
              </details>
            )}
            {state.profile && (
              <Notice tone="warn">
                Data {state.profile.name} akan dicadangkan lebih dahulu. Bila pencadangan gagal, pemulihan
                dihentikan.
              </Notice>
            )}
            <Toggle
              checked={agreed}
              onValue={accept}
              label={'Saya ingin memulihkan data ' + data.company + '.'}
            />
          </>
        )}
        <Notice tone="bad">{problem.message}</Notice>
      </div>
    </DialogBox>
  )
}

const adminLabels: Record<string, string> = {
  ...labels,
  init: 'Pembuatan usaha',
  item: 'Perubahan katalog',
  account: 'Akun kas',
  category: 'Kategori',
  lock: 'Penguncian periode',
  draft: 'Simpan draf',
  dropDraft: 'Hapus draf',
  countDraft: 'Draf opname',
  profile: 'Profil usaha',
  attach: 'Lampiran',
  relink: 'Tautkan ulang',
  backup: 'Pencadangan',
  restore: 'Pemulihan',
  importItems: 'Impor katalog',
  preferences: 'Preferensi',
  destination: 'Lokasi cadangan'
}

function PeriodLock() {
  const { state, transact, busy } = useBook()
  const [until, set] = useState(today())
  const [confirm, allow] = useState(false)
  const { handle, problem } = useProblem()
  return (
    <Card
      title="Kunci periode"
      sub={
        state.profile.lock
          ? 'Terkunci sampai ' + fullDate(state.profile.lock)
          : 'Belum ada periode yang dikunci'
      }
    >
      <div className="card-body stack narrow">
        <Notice tone="warn">
          Transaksi sampai tanggal ini tidak dapat ditambahkan atau dibalik lagi. Periksa rekonsiliasi dan
          buat cadangan sebelum mengunci.
        </Notice>
        <Input
          label="Kunci hingga"
          type="date"
          value={until}
          max={today()}
          min={state.profile.start}
          onValue={v => {
            set(v)
            allow(false)
          }}
        />
        <Toggle
          checked={confirm}
          onValue={allow}
          label="Saya telah meninjau periode ini dan menyetujui penguncian permanen."
        />
        <Button
          icon={LockKeyhole}
          disabled={!confirm || busy}
          kind="primary"
          onClick={() =>
            void transact('lock', { until }, { message: 'Periode telah dikunci.' })
              .then(() => allow(false))
              .catch(handle)
          }
        >
          Kunci periode
        </Button>
        <Notice tone="bad">{problem.message}</Notice>
      </div>
    </Card>
  )
}
function Activity() {
  const { open } = useBook()
  const [offset, move] = useState(0)
  const { data = [], error } = useData('audit', { offset, limit: 51 })
  return (
    <Card title="Riwayat aktivitas" className="table-card">
      <Notice tone="bad">{error}</Notice>
      <Table heads={['Waktu', 'Tindakan', 'Referensi', 'Alasan', '']} empty={!data.length}>
        {data.slice(0, 50).map(log => (
          <tr key={log.id}>
            <td>{stamp(log.at)}</td>
            <td>{adminLabels[log.action] || log.action}</td>
            <td>
              <LinkDoc id={log.no ? log.target : undefined}>{log.no || '—'}</LinkDoc>
            </td>
            <td>{log.reason || '—'}</td>
            <td>
              <Button
                kind="plain"
                onClick={() =>
                  open({
                    kind: 'audit',
                    id: log.id,
                    title: adminLabels[log.action],
                    data: { before: log.before, after: log.after }
                  })
                }
              >
                Rincian
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <Pager offset={offset} set={move} more={data.length > 50} />
    </Card>
  )
}
export function AuditDetail({ overlay }: { overlay: Overlay }) {
  const { data, error } = useData('auditDetail', { id: overlay.id })
  const info = data || overlay.data
  return (
    <DialogBox title={overlay.title || 'Rincian aktivitas'} wide back={!overlay.data}>
      <div className="stack">
        <Notice tone="bad">{error}</Notice>
        {info &&
          Object.entries(info).map(([key, value]) => (
            <div key={key}>
              <h3>
                {({ before: 'Sebelum', after: 'Sesudah', details: 'Rincian' } as Record<string, string>)[
                  key
                ] || key}
              </h3>
              <pre className="audit-pre">{JSON.stringify(value, null, 2) || '—'}</pre>
            </div>
          ))}
        {!info && !error && <small>Tidak ada perubahan data tambahan.</small>}
      </div>
    </DialogBox>
  )
}
export function Settings() {
  const { state, params } = useBook()
  const [tab, set] = useState(String(params.tab || 'profile'))
  const { data, error } = useData('backup', {}, tab === 'backup')
  return (
    <div className="page">
      <Title
        name="Pengaturan"
        subtitle={'BukuUsaha v' + state.version + ' · Satu usaha, penyimpanan lokal'}
      />
      <Tabs
        value={tab}
        set={set}
        list={{
          profile: 'Profil usaha',
          accounts: 'Akun & kategori',
          backup: 'Cadangan & pemulihan',
          period: 'Periode',
          audit: 'Aktivitas'
        }}
      />
      {tab === 'profile' && <ProfileSettings />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'period' && <PeriodLock />}
      {tab === 'audit' && <Activity />}
      {tab === 'backup' && (data ? <BackupSettings info={data} /> : <Loading error={error} />)}
    </div>
  )
}
