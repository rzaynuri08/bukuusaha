import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Wallet,
  Package,
  ReceiptText,
  ChartSpline,
  ClipboardList,
  Plus,
  Boxes,
  CheckCircle2,
  Clock3,
  HandCoins,
  ChevronRight,
  BookOpenCheck
} from 'lucide-react'
import { units } from '../domain/numbers.mjs'
import { billNames, labels } from '../domain/accounts.mjs'
import { useBook, useData } from './hooks'
import { Button, Card, Title, Period, Badge, Empty, Stage, Loading, Notice, Tabs } from './atoms'
import { period, miniDate, shortDate, rp, compact, titleFor, addDays } from './format'
import type { Overview } from './model'
import type { LucideIcon } from 'lucide-react'

export function Metric({
  name,
  value,
  foot,
  icon: Icon,
  tone = 'teal',
  onClick
}: {
  name: string
  value: string
  foot: string
  icon: LucideIcon
  tone?: string
  onClick?: () => void
}) {
  return (
    <button type="button" className={'metric card ' + tone} onClick={onClick} disabled={!onClick}>
      {tone === 'feature' && (
        <svg className="metric-wave" viewBox="0 0 160 120" fill="none" aria-hidden>
          {Array.from({ length: 13 }, (_, i) => (
            <path
              d={
                'M ' +
                (i * 8 - 15) +
                ' 135 Q 50 ' +
                (100 - i * 5) +
                ' 130 ' +
                (77 - i * 4) +
                ' T 180 ' +
                (35 - i * 5)
              }
              key={i}
              stroke="currentColor"
              strokeWidth="1"
            />
          ))}
        </svg>
      )}
      <span className="metric-label">
        <span className="metric-icon">
          <Icon size={17} />
        </span>
        {name}
        {onClick && <ArrowUpRight size={15} />}
      </span>
      <strong title={value} className={value.length > 14 ? 'long-value' : ''}>
        {value}
      </strong>
      <small>{foot}</small>
    </button>
  )
}

function Chart({ data }: { data: Overview }) {
  const [key, set] = useState('sales')
  const [active, show] = useState<number | null>(null)
  const points = useMemo(() => {
    const map = new Map(data.series.map(s => [s.date, s]))
    const days = 1 + Math.floor((Date.parse(data.until) - Date.parse(data.from)) / 86400000)
    const span = Math.ceil(days / 45)
    const result = []
    for (let i = 0; i < days; i += span) {
      const day = addDays(i, data.from)
      let amount = 0
      for (let k = 0; k < Math.min(span, days - i); k++) {
        const hit = map.get(addDays(k, day))
        amount += hit?.[key as 'sales' | 'cash' | 'profit'] || 0
      }
      const label =
        miniDate(day) + (span > 1 ? ' – ' + miniDate(addDays(Math.min(span, days - i) - 1, day)) : '')
      result.push({ day, label, amount })
    }
    return result
  }, [data, key])
  const max = Math.max(0, ...points.map(p => p.amount)),
    min = Math.min(0, ...points.map(p => p.amount))
  const range = max - min
  const interval = range ? Math.pow(10, Math.floor(Math.log10(range))) : 1000
  const step = range ? Math.max(1, (Math.ceil(range / 4 / (interval / 4)) * interval) / 4) : 1000
  const low = Math.floor(min / step) * step,
    high = Math.max(low + 4 * step, Math.ceil(max / step) * step)
  const X = (i: number) => (points.length > 1 ? 10 + (i * 600) / (points.length - 1) : 310)
  const Y = (n: number) => 14 + ((high - n) * 140) / (high - low)
  const line = points.map((pt, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(pt.amount)).join(' ')
  const idx = active == null ? null : Math.min(points.length - 1, Math.max(0, active))
  const ticks = [0, 1, 2, 3, 4]
  const labels = [...new Set(Array.from({ length: 6 }, (_, i) => Math.round((i * (points.length - 1)) / 5)))]
  const selected = idx == null ? null : points[idx]
  return (
    <Card
      title="Kinerja usaha"
      className="trend"
      action={
        <Tabs
          value={key}
          set={k => {
            set(k)
            show(null)
          }}
          list={{ sales: 'Omzet', profit: 'Laba', cash: 'Arus kas' }}
        />
      }
    >
      <div className="chart-content">
        <div className="axis-labels">
          {ticks.map(i => (
            <span key={i}>{compact(Math.round(high - ((high - low) * i) / 4))}</span>
          ))}
        </div>
        <div
          className="plot"
          tabIndex={0}
          role="group"
          aria-label="Grafik per periode. Gunakan panah kiri dan kanan untuk menelusuri."
          onFocus={() => show(points.length - 1)}
          onBlur={() => show(null)}
          onKeyDown={e => {
            if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
              e.preventDefault()
              show(Math.min(points.length - 1, Math.max(0, (idx ?? 0) + (e.key === 'ArrowLeft' ? -1 : 1))))
            }
          }}
          onPointerMove={e => {
            const rect = e.currentTarget.getBoundingClientRect()
            show(Math.round(((e.clientX - rect.left) * (points.length - 1)) / rect.width))
          }}
          onPointerLeave={() => show(null)}
        >
          <svg preserveAspectRatio="none" viewBox="0 0 620 166" aria-hidden>
            <defs>
              <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#18af8a" stopOpacity=".22" />
                <stop offset="100%" stopColor="#18af8a" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {ticks.map(i => (
              <path d={'M 8 ' + (14 + i * 35) + ' H 612'} key={i} stroke="#dce5e4" strokeDasharray="4 4" />
            ))}
            {points.length > 1 && (
              <path d={line + ' L610 ' + Y(0) + ' L10 ' + Y(0) + 'Z'} fill="url(#area)" />
            )}
            <path
              d={line}
              fill="none"
              stroke="#05836c"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {points.length === 1 && <circle cx={310} cy={Y(points[0].amount)} r="4" fill="#05836c" />}
            {idx != null && selected && (
              <>
                <path d={'M ' + X(idx) + ' 13 V155'} stroke="#0e7e71" strokeDasharray="4 3" />
                <circle
                  cx={X(idx)}
                  cy={Y(selected.amount)}
                  r={5}
                  fill="#00745e"
                  stroke="white"
                  strokeWidth={2}
                />
              </>
            )}
          </svg>
          {!range && !selected && <div className="no-chart">Belum ada transaksi pada periode ini.</div>}
          {idx != null && selected && (
            <div
              role="status"
              className="chart-tip"
              style={{ left: Math.max(15, Math.min(85, (X(idx) / 620) * 100)) + '%' }}
            >
              {selected.label}
              <b>{rp(selected.amount)}</b>
            </div>
          )}
          <div className="chart-x">
            {labels.map(i => (
              <span key={i} style={{ left: (X(i) / 620) * 100 + '%' }}>
                {miniDate(points[i].day)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}
export function Dashboard() {
  const { state, open, go, detail } = useBook()
  const [dates, setDates] = useState(period())
  const { data: d, error } = useData('dashboard', { ...dates })
  const navigate = (type: string) => go('reports', { type, ...dates })
  const sale = () => open({ kind: 'editor', mode: 'sale' })
  return (
    <div className="page">
      <Title name="Dashboard" subtitle="Ringkasan keuangan dan pekerjaan Anda.">
        <Period value={dates} set={setDates} />
        <Button kind="primary" icon={Plus} onClick={sale}>
          Penjualan baru
        </Button>
      </Title>
      {state.backupError && (
        <Notice tone="warn">
          Cadangan terakhir gagal.{' '}
          <button className="text-link" onClick={() => go('prefs', { tab: 'backup' })}>
            Periksa lokasi penyimpanan
          </button>
        </Notice>
      )}
      {!state.profile.opening && (
        <div className="setup-line">
          <BookOpenCheck size={20} />
          <span>Sudah ada kas, stok, atau tagihan sebelum memakai BukuUsaha?</span>
          <Button kind="soft" onClick={() => open({ kind: 'opening' })}>
            Isi saldo awal <ArrowRight size={15} />
          </Button>
        </div>
      )}
      {error || !d ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="metrics">
            <Metric
              name="Total kas & bank"
              value={rp(d.cashTotal)}
              icon={Wallet}
              tone="feature"
              foot="Termasuk dompet digital"
              onClick={() => navigate('cash')}
            />
            <Metric
              name="Omzet bersih"
              value={rp(d.revenue)}
              icon={ReceiptText}
              foot="Setelah diskon dan retur"
              onClick={() => navigate('sales')}
            />
            <Metric
              name="Laba bersih"
              value={rp(d.profit)}
              icon={ChartSpline}
              tone={d.profit < 0 ? 'rose' : 'violet'}
              foot="Sebelum pajak"
              onClick={() => navigate('profit')}
            />
            <Metric
              name="Nilai stok"
              value={rp(d.inventory)}
              icon={Package}
              tone="amber"
              foot={d.lowCount ? d.lowCount + ' item mencapai batas minimum' : 'Bahan dan barang jadi'}
              onClick={() => navigate('inventory')}
            />
          </div>
          <div className="dash-row">
            <Chart data={d} />
            <Card
              title="Status pesanan"
              className="order-summary"
              action={
                <Button kind="plain" onClick={() => go('jobs')}>
                  Lihat semua <ArrowRight size={14} />
                </Button>
              }
            >
              <div className="job-stats">
                {(
                  [
                    ['new', 'Masuk', ClipboardList, 'neutral'],
                    ['active', 'Dikerjakan', Clock3, 'blue'],
                    ['ready', 'Siap diambil', CheckCircle2, 'green'],
                    ['unpaid', 'Belum lunas', HandCoins, 'orange']
                  ] as const
                ).map(([key, label, Icon, tone]) => (
                  <button key={key} onClick={() => go('jobs', { filter: key })}>
                    <span className={'soft-icon ' + tone}>
                      <Icon size={17} />
                    </span>
                    {label}
                    <b>{d.stages[key]}</b>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            </Card>
          </div>
          <div className="dash-row">
            <Card
              title="Transaksi terakhir"
              className="list-card"
              action={
                <Button kind="plain" onClick={() => go('sales', { all: true })}>
                  Riwayat <ArrowRight size={14} />
                </Button>
              }
            >
              {d.recent.length ? (
                <div className="line-list">
                  {d.recent.map(r => (
                    <button key={r.id} onClick={() => detail(r.docId)}>
                      <span className="soft-icon teal">
                        <ReceiptText size={17} />
                      </span>
                      <span className="line-title">
                        <b>{r.label}</b>
                        <small>
                          {r.no} · {titleFor(labels, r.kind)}
                        </small>
                      </span>
                      <small>{miniDate(r.date)}</small>
                      <strong>{rp(r.amount)}</strong>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  small
                  title="Belum ada transaksi"
                  text="Catat penjualan atau pembelian untuk mulai melihat riwayat."
                />
              )}
            </Card>
            <Card
              title="Stok menipis"
              action={
                <Button kind="plain" onClick={() => go('inventory', { low: true })}>
                  Lihat stok <ArrowRight size={14} />
                </Button>
              }
              className="list-card"
            >
              {d.low.length ? (
                <div className="line-list">
                  {d.low.map(s => (
                    <button
                      key={s.id}
                      onClick={() => go('reports', { type: 'moves', itemId: s.id, ...dates })}
                    >
                      <span className="soft-icon orange">
                        <Boxes size={17} />
                      </span>
                      <span className="line-title">
                        <b>{s.name}</b>
                        <small>
                          Minimum {units(s.min)} {s.unit}
                        </small>
                      </span>
                      <Badge tone={s.qty ? 'orange' : 'red'}>
                        {s.qty ? units(s.qty) + ' ' + s.unit : 'Habis'}
                      </Badge>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  small
                  icon={Boxes}
                  title="Tidak ada peringatan stok"
                  text="Tetapkan stok minimum di katalog."
                />
              )}
            </Card>
          </div>
          <div className="dashboard-pair">
            <Card
              className="list-card"
              title="Tenggat terdekat"
              action={
                <Button kind="plain" onClick={() => go('production')}>
                  Antrean <ArrowRight size={14} />
                </Button>
              }
            >
              {d.jobs.length ? (
                <div className="line-list">
                  {d.jobs.map(j => (
                    <button key={j.id} onClick={() => detail(j.id)}>
                      <span className="line-title">
                        <b>{j.title || j.party || j.lines[0].name}</b>
                        <small>
                          {j.no} · {j.deadline ? shortDate(j.deadline) : 'Tanpa tenggat'}
                        </small>
                      </span>
                      <Stage stage={j.stage} />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  small
                  icon={ClipboardList}
                  title="Tidak ada pesanan aktif"
                  action={
                    <Button kind="plain" onClick={() => open({ kind: 'editor', mode: 'order' })}>
                      Buat pesanan
                    </Button>
                  }
                />
              )}
            </Card>
            <Card
              title="Tagihan mendatang"
              className="list-card"
              action={
                <Button kind="plain" onClick={() => go('bills')}>
                  Semua tagihan <ArrowRight size={14} />
                </Button>
              }
            >
              {d.bills.length ? (
                <div className="line-list">
                  {d.bills.map(b => (
                    <button key={b.id} onClick={() => detail(b.docId)}>
                      <span className="line-title">
                        <b>{b.party}</b>
                        <small className={b.overdue ? 'red' : ''}>
                          {billNames[b.type]} · {shortDate(b.due)} {b.overdue ? '· Terlambat' : ''}
                        </small>
                      </span>
                      <strong>{rp(b.left)}</strong>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty small icon={CheckCircle2} title="Tidak ada tagihan terbuka" />
              )}
            </Card>
          </div>
          <div className="dashboard-pair">
            <Card
              title="Produk terlaris"
              className="list-card"
              sub="Berdasarkan omzet bersih"
              action={
                <Button kind="plain" onClick={() => navigate('best')}>
                  Semua produk <ArrowRight size={14} />
                </Button>
              }
            >
              {d.leaders.length ? (
                <div className="line-list">
                  {d.leaders.map((l, i) => (
                    <button
                      key={l.id}
                      onClick={() => go('reports', { type: 'sales', itemId: l.id, ...dates })}
                    >
                      <span className="soft-icon">{i + 1}</span>
                      <span className="line-title">
                        <b>{l.name}</b>
                        <small>
                          {l.qty} terjual{l.category ? ' · ' + l.category : ''}
                        </small>
                      </span>
                      <strong>{rp(l.net)}</strong>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  small
                  title="Belum ada penjualan"
                  text="Item yang sudah diserahkan akan muncul di sini."
                />
              )}
            </Card>
            <Card
              title="Antrean desain"
              className="list-card"
              action={
                <Button kind="plain" onClick={() => go('production')}>
                  Buka produksi <ArrowRight size={14} />
                </Button>
              }
            >
              {d.design.length ? (
                <div className="line-list">
                  {d.design.map(j => (
                    <button key={j.id} onClick={() => detail(j.id)}>
                      <span className="line-title">
                        <b>{j.title || j.party || j.lines[0].name}</b>
                        <small>
                          {j.no} · {j.revisions.length} revisi
                        </small>
                      </span>
                      <Stage stage={j.stage} />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty small title="Tidak ada desain yang menunggu" />
              )}
            </Card>
          </div>
          <div className="dashboard-pair">
            <Card
              title="Posisi keuangan"
              sub={'Per ' + shortDate(d.until)}
              action={
                <Button kind="plain" onClick={() => navigate('balance')}>
                  Neraca <ArrowRight size={14} />
                </Button>
              }
            >
              <dl className="summary-lines">
                {[
                  ...d.cash.map(a => [a.name, a.balance] as const),
                  ['Piutang', d.ar],
                  ['Utang', d.ap],
                  ['DP pelanggan', d.dp],
                  ['Uang muka pembelian', d.prepaid],
                  ['Pekerjaan dalam proses', d.wip]
                ].map(([name, amount]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{rp(Number(amount))}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card
              title="Hasil periode"
              sub={shortDate(d.from) + ' – ' + shortDate(d.until)}
              action={
                <Button kind="plain" onClick={() => navigate('profit')}>
                  Laba rugi <ArrowRight size={14} />
                </Button>
              }
            >
              <dl className="summary-lines">
                {[
                  ['Pembelian diterima', d.purchased],
                  ['Harga pokok penjualan', d.cogs],
                  ['Laba kotor', d.gross],
                  ['Beban operasional', d.expenses],
                  ['Pendapatan lain', d.other],
                  ['Biaya gagal cetak', d.waste],
                  ['Laba sebelum pajak', d.profit]
                ].map(([name, amount]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{rp(Number(amount))}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
