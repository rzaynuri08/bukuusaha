import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Box,
  CheckCheck,
  Copy,
  ExternalLink,
  FilePlus,
  FileText,
  History,
  Layers3,
  Link2,
  PackageCheck,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Truck,
  Wallet
} from 'lucide-react'
import { units, quantity, portion, today } from '../domain/numbers.mjs'
import { labels, stageNames, billNames, incoming } from '../domain/accounts.mjs'
import { openStages } from '../domain/sales.mjs'
import {
  Badge,
  Button,
  Card,
  CashSelect,
  DialogBox,
  Empty,
  FormButtons,
  IconButton,
  Input,
  Amount,
  Area,
  Notice,
  Pager,
  SearchBox,
  Select,
  Title,
  Table,
  Toggle,
  Tabs,
  Stage,
  Paid,
  LinkDoc,
  Loading,
  Outputs
} from './atoms'
import { useBook, useProblem, unwrap, useData, useTask, useDelayed } from './hooks'
import { addDays, rp, signed, shortDate, miniDate, errorText, titleFor, bytes } from './format'
import { existingData, MaterialRows } from './Editor'
import type { Material } from './Editor'
import type { Action, Bag, Detail, Doc, Mode, Overlay, Attachment } from './model'

import { outstanding, allocatedPayment } from '../domain/trade-report.mjs'

const heading = { sale: 'Penjualan', order: 'Pesanan', purchase: 'Pembelian' }
const cta = { sale: 'Penjualan baru', order: 'Pesanan baru', purchase: 'Pembelian baru' }
const description = {
  sale: 'Riwayat penjualan langsung dan bukti transaksi.',
  order: 'Kelola tenggat, produksi, penyerahan, dan uang muka.',
  purchase: 'Catat belanja dan penerimaan barang per kiriman.'
}
const openPurchase = (d: Doc) => ['ordered', 'shipping', 'partial'].includes(d.stage)
const jobOpen = (d: Doc) => d.type === 'order' && openStages.includes(d.stage)

export function Documents({ mode }: { mode: Mode }) {
  const { state, params, open, detail, transact, message } = useBook()
  const [text, search] = useState('')
  const [filter, choose] = useState(String(params.filter || ''))
  const [all, toggle] = useState(!!params.all)
  const [offset, move] = useState(0)
  const [from, setFrom] = useState(''),
    [until, setUntil] = useState('')
  const query = useDelayed(text)
  const drafts = state.drafts.filter(d => d.type === mode)
  const options: Record<string, string> = {
    '': 'Semua status',
    unpaid: 'Belum lunas',
    ...(mode === 'order'
      ? {
          new: 'Masuk',
          active: 'Dikerjakan',
          ready: 'Siap diambil',
          delivered: 'Diserahkan',
          cancelled: 'Dibatalkan'
        }
      : {}),
    ...(mode === 'purchase'
      ? {
          pending: 'Belum selesai',
          ordered: 'Dipesan',
          shipping: 'Dalam pengiriman',
          partial: 'Diterima sebagian',
          received: 'Diterima seluruhnya',
          closed: 'Sisa dibatalkan',
          cancelled: 'Dibatalkan'
        }
      : {}),
    ...(mode === 'sale' ? { delivered: 'Dikonfirmasi' } : {}),
    reversed: 'Dibalik'
  }
  const { data, error, loading } = useData('docs', {
    type: all ? undefined : mode,
    stage: Object.hasOwn(stageNames, filter) ? filter : undefined,
    filter,
    from,
    until,
    query,
    limit: 50,
    offset
  })
  const create = () => open({ kind: 'editor', mode })
  const list = data?.list || []
  return (
    <div className="page">
      <Title
        name={all ? 'Riwayat transaksi' : heading[mode]}
        subtitle={all ? 'Buka dokumen untuk meninjau jurnal dan mutasi.' : description[mode]}
      >
        {mode === 'sale' && (
          <Button
            icon={History}
            onClick={() => {
              toggle(!all)
              choose('')
              move(0)
            }}
          >
            {all ? 'Penjualan langsung' : 'Semua transaksi'}
          </Button>
        )}
        <Button icon={Plus} kind="primary" onClick={create}>
          {cta[mode]}
        </Button>
      </Title>
      {drafts.length > 0 && (
        <Card className="drafts" title={'Draf tersimpan (' + drafts.length + ')'}>
          <div className="draft-list">
            {drafts.map(d => {
              const v = d.payload.values as Record<string, string>
              return (
                <div key={d.id}>
                  <FileText size={18} />
                  <span>
                    <b>{v.title || v.party || heading[mode]}</b>
                    <small>
                      {shortDate(d.date)} · {(d.payload.rows as unknown[]).length} item
                    </small>
                  </span>
                  <Button kind="plain" onClick={() => open({ kind: 'editor', mode, id: d.id })}>
                    Lanjutkan
                  </Button>
                  <IconButton
                    label="Hapus draf"
                    icon={Trash2}
                    onClick={() => {
                      if (confirm('Hapus draf ini?'))
                        void transact('dropDraft', { id: d.id }).catch(e => message(errorText(e), 'error'))
                    }}
                  />
                </div>
              )
            })}
          </div>
        </Card>
      )}
      <Card className="table-card">
        <div className="filters">
          <SearchBox
            value={text}
            set={v => {
              search(v)
              move(0)
            }}
            placeholder="Nomor, nama, telepon, atau item…"
          />
          {!all && (
            <select
              aria-label="Status dokumen"
              value={filter}
              onChange={e => {
                choose(e.target.value)
                move(0)
              }}
            >
              {Object.entries(options).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
          <input
            aria-label="Dari tanggal"
            type="date"
            value={from}
            onChange={e => {
              setFrom(e.target.value)
              move(0)
            }}
          />
          <span>–</span>
          <input
            aria-label="Sampai tanggal"
            type="date"
            value={until}
            onChange={e => {
              setUntil(e.target.value)
              move(0)
            }}
          />
          {(from || until || text || filter) && (
            <Button
              kind="plain"
              onClick={() => {
                setFrom('')
                setUntil('')
                search('')
                choose('')
                move(0)
              }}
            >
              Reset
            </Button>
          )}
        </div>
        {error ? (
          <Notice tone="bad">{error}</Notice>
        ) : loading && !data ? (
          <Loading />
        ) : (
          <Table
            heads={[
              'Dokumen',
              all ? 'Jenis' : 'Rincian',
              mode === 'purchase' ? 'Penjual' : 'Pihak',
              'Status',
              'Pembayaran',
              'Total',
              'Sisa',
              ''
            ]}
            nums={[5, 6]}
            empty={!list.length}
            emptyTitle={query || filter ? 'Dokumen tidak ditemukan' : 'Belum ada transaksi'}
            emptyText="Sesuaikan filter atau mulai transaksi baru."
            action={
              <Button kind="plain" icon={Plus} onClick={create}>
                {cta[mode]}
              </Button>
            }
          >
            {list.map(d => (
              <tr key={d.id}>
                <td>
                  <LinkDoc id={d.id}>{d.no}</LinkDoc>
                  <small>{shortDate(d.date)}</small>
                  {d.deadline && (
                    <small className={d.deadline < today() && jobOpen(d) ? 'red' : ''}>
                      Tenggat {miniDate(d.deadline)}
                    </small>
                  )}
                </td>
                <td className="constrain">
                  {all ? titleFor(labels, d.type) : d.title || d.lines[0]?.name || '—'}
                  <small>{d.lines.length ? d.lines.length + ' item' : d.note}</small>
                </td>
                <td className="constrain">
                  {d.party || '—'}
                  <small>{d.phone}</small>
                </td>
                <td>
                  <Stage stage={d.stage} />
                </td>
                <td>
                  <Paid doc={d} />
                </td>
                <td className="num bold">{rp(d.total)}</td>
                <td className="num">
                  {['order', 'sale', 'purchase'].includes(d.type) ? rp(outstanding(d)) : '—'}
                </td>
                <td>
                  <IconButton label={'Buka ' + d.no} icon={ArrowUpRight} onClick={() => detail(d.id)} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <Pager offset={offset} set={move} more={!!data?.more} />
      </Card>
    </div>
  )
}

export function JobQueue() {
  const { open, detail } = useBook()
  const [text, search] = useState('')
  const [offset, move] = useState(0)
  const { data, error } = useData('docs', {
    type: 'order',
    open: true,
    limit: 200,
    offset,
    query: useDelayed(text)
  })
  const columns = [
    { name: 'Masuk', keys: ['new'], tone: 'teal' },
    { name: 'Desain & revisi', keys: ['design', 'approval', 'revision', 'approved'], tone: 'violet' },
    { name: 'Produksi', keys: ['processing', 'print', 'finishing'], tone: 'amber' },
    { name: 'Siap diambil', keys: ['ready'], tone: 'green' }
  ]
  return (
    <div className="page">
      <Title
        name="Antrean produksi"
        subtitle="Buka kartu pesanan untuk memperbarui tahap atau mencatat bahan."
      >
        <Button kind="primary" icon={Plus} onClick={() => open({ kind: 'editor', mode: 'order' })}>
          Pesanan baru
        </Button>
      </Title>
      <div className="tool-row">
        <SearchBox
          value={text}
          set={v => {
            search(v)
            move(0)
          }}
          placeholder="Cari pekerjaan…"
        />
        <div className="grow" />
        <Button icon={TriangleAlert} onClick={() => open({ kind: 'action', action: 'waste' })}>
          Catat gagal cetak
        </Button>
      </div>
      {error || !data ? (
        <Loading error={error} />
      ) : (
        <div className="kanban">
          {columns.map(c => {
            const list = data.list
              .filter(d => c.keys.includes(d.stage))
              .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
            return (
              <section key={c.name}>
                <h3>
                  {c.name}
                  <Badge tone={c.tone}>{list.length}</Badge>
                </h3>
                {list.map(d => (
                  <button key={d.id} className="card job-card" onClick={() => detail(d.id)}>
                    <div className="section-heading">
                      <small>{d.no}</small>
                      <Paid doc={d} />
                    </div>
                    <b>{d.title || d.lines[0].name}</b>
                    <small>
                      {d.party || 'Tanpa nama'} · {d.lines.length} item
                    </small>
                    <div>
                      <Stage stage={d.stage} />
                    </div>
                    <div className={'job-date ' + (d.deadline && d.deadline < today() ? 'red' : '')}>
                      {d.deadline ? 'Tenggat ' + shortDate(d.deadline) : 'Tanpa tenggat'}
                    </div>
                  </button>
                ))}
                {!list.length && <div className="empty-lane">Belum ada pekerjaan</div>}
              </section>
            )
          })}
        </div>
      )}
      <Pager size={200} offset={offset} set={move} more={!!data?.more} />
    </div>
  )
}

function Files({ doc, files }: { doc: Doc; files: Attachment[] }) {
  const { refresh } = useBook()
  const task = useTask()
  function add(scope: string, linked = false, relink?: string) {
    void task(async () => {
      const result = await unwrap(window.buku.attach({ target: doc.id, scope, linked, relink }))
      if (result) await refresh()
      return result
    }, 'Lampiran tersimpan.')
  }
  return (
    <div className="stack">
      <div className="action-row">
        <Button icon={Paperclip} onClick={() => add('proof')}>
          Bukti transaksi
        </Button>
        {doc.type === 'order' && (
          <>
            <Button icon={FilePlus} onClick={() => add('job')}>
              Salin file kerja
            </Button>
            <Button icon={Link2} onClick={() => add('job', true)}>
              Tautkan file
            </Button>
          </>
        )}
      </div>
      <small>
        PDF, PNG, atau JPG untuk bukti.{' '}
        {doc.type === 'order'
          ? 'File kerja juga mendukung SVG, CDR, PSD, AI, dan ZIP. Tautan perlu disertakan saat backup untuk pindah komputer.'
          : ''}
      </small>
      {!files.length && <Empty title="Belum ada lampiran" icon={Paperclip} small />}
      {files.map(f => (
        <div className="file-line" key={f.id}>
          <FileText size={19} />
          <span>
            <b>{f.name}</b>
            <small>
              {bytes(f.size)} · {f.missing ? 'Berkas tidak tersedia' : f.linked ? 'Tautan' : 'Tersalin'}
            </small>
          </span>
          {!f.missing && (
            <Button icon={ExternalLink} onClick={() => task(() => unwrap(window.buku.openAttachment(f.id)))}>
              Buka
            </Button>
          )}
          {(f.missing || f.linked) && f.scope === 'job' && (
            <Button onClick={() => add('job', true, f.id)}>Tautkan ulang</Button>
          )}
        </div>
      ))}
    </div>
  )
}

function DetailBody({ data }: { data: Detail }) {
  const { state, next, detail } = useBook()
  const d = data.doc
  const [tab, choose] = useState('info')
  const order = d.type === 'order',
    purchase = d.type === 'purchase',
    sale = d.type === 'sale'
  const active = jobOpen(d),
    pending = purchase && openPurchase(d)
  const trade = order || purchase || sale
  const done = d.stage === 'delivered'
  const latest = data.events.findLast(e => !e.reversedBy && e.kind !== 'reverse')
  const action = (action: Action, extra: Bag = {}) => next({ kind: 'action', doc: d, action, data: extra })
  const accounts = new Map(state.accounts.map(a => [a.id, a.name]))
  const net = d.total - d.returns - (d.cancelled || 0)
  const cost = d.lines.reduce((v, l) => v + l.cogs - (l.returnCost || 0), 0)
  const repeat = (replace = false) =>
    next({ kind: 'editor', mode: d.type as Mode, data: existingData(d, state.items, replace) })
  function replace() {
    if (trade) return repeat(true)
    if (d.type === 'opening') return next({ kind: 'opening' })
    if (d.type === 'adjust' || d.type === 'waste')
      return next({
        kind: 'action',
        action: d.type,
        id: d.itemId,
        data: { replaces: d.id, previousNo: d.no }
      })
    if (d.type === 'count') return next({ kind: 'count', data: { replaces: d.id, previousNo: d.no } })
    next({ kind: 'finance', action: d.type, doc: d, data: { replaces: d.id, account: d.from || d.account } })
  }
  return (
    <DialogBox
      title={d.no}
      sub={titleFor(labels, d.type) + ' · ' + shortDate(d.date)}
      wide
      footer={
        <>
          {latest && (
            <Button
              kind="quiet"
              icon={RotateCcw}
              onClick={() =>
                action('reverse', { eventId: latest.id, original: latest.no, kind: latest.kind })
              }
            >
              Balik transaksi
            </Button>
          )}
          <div className="grow" />
          <Outputs options={{ docId: d.id }} invoice={sale || order} />
          {active && (
            <Button kind="primary" icon={CheckCheck} onClick={() => action('deliver')}>
              Serahkan
            </Button>
          )}
          {pending && (
            <Button kind="primary" icon={PackageCheck} onClick={() => action('receipt')}>
              Terima barang
            </Button>
          )}
          {d.stage === 'reversed' && !data.replacement && (
            <Button kind="primary" icon={Plus} onClick={replace}>
              Buat pengganti
            </Button>
          )}
          {sale && done && (
            <Button kind="primary" icon={Plus} onClick={() => next({ kind: 'editor', mode: 'sale' })}>
              Penjualan baru
            </Button>
          )}
        </>
      }
    >
      <div className="stack">
        <div className="doc-summary">
          <div>
            <div className="action-row">
              <Stage stage={d.stage} />
              {trade && <Paid doc={d} />}
            </div>
            <h3>{d.title || d.party || d.category || d.lines[0]?.name || titleFor(labels, d.type)}</h3>
            <small>
              {[d.title && d.party, d.phone, d.deadline ? 'Tenggat ' + shortDate(d.deadline) : '']
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          <div className="num">
            <small>{trade ? 'Total bersih' : 'Nilai'}</small>
            <strong>{rp(net)}</strong>
            {trade && (
              <small>
                Terbayar {rp(allocatedPayment(d))} · Sisa {rp(outstanding(d))}
              </small>
            )}
          </div>
        </div>
        {d.change > 0 && (
          <div className="amount-banner">
            <b>Kembalian</b>
            <strong>{rp(d.change)}</strong>
          </div>
        )}
        {d.replaces && (
          <Notice>
            Pengganti <LinkDoc id={d.replacesId}>{d.replaces}</LinkDoc>
          </Notice>
        )}
        {data.replacement && (
          <Button kind="plain" onClick={() => detail(data.replacement)}>
            Buka pengganti <ArrowRight size={14} />
          </Button>
        )}
        <Tabs
          value={tab}
          set={choose}
          list={{
            info: 'Rincian',
            ...(order ? { work: 'Pekerjaan' } : {}),
            history: 'Riwayat',
            journal: 'Jurnal & stok',
            files: 'Lampiran (' + data.files.length + ')'
          }}
        />
        {tab === 'info' && (
          <>
            <div className="action-row">
              {active && (
                <Button kind="soft" icon={Layers3} onClick={() => action('stage')}>
                  Ubah tahap
                </Button>
              )}
              {active && d.lines.some(l => ['print', 'vendor'].includes(l.kind)) && (
                <Button icon={Box} onClick={() => action('consume')}>
                  Pakai bahan
                </Button>
              )}
              {(active || pending) && outstanding(d) > 0 && (
                <Button icon={Banknote} onClick={() => action('advance')}>
                  {active ? 'Terima DP' : 'Uang muka'}
                </Button>
              )}
              {(done ||
                (purchase && d.stage !== 'reversed' && d.lines.some(l => l.receivedQ > l.returnedQ))) && (
                <Button icon={RotateCcw} onClick={() => action(purchase ? 'purchaseReturn' : 'saleReturn')}>
                  Retur
                </Button>
              )}
              {done && d.parts.length > 0 && <Button onClick={() => action('waste')}>Gagal cetak</Button>}
              {active && (
                <Button kind="quiet" onClick={() => action('cancelOrder')}>
                  Batalkan pesanan
                </Button>
              )}
              {pending && (
                <Button icon={Truck} onClick={() => action('shipment')}>
                  Perbarui kiriman
                </Button>
              )}
              {pending && (
                <Button kind="quiet" onClick={() => action('cancelPurchase')}>
                  Batalkan sisa
                </Button>
              )}
              {trade && d.stage !== 'reversed' && (
                <Button kind="plain" icon={Copy} onClick={() => repeat()}>
                  Ulangi
                </Button>
              )}
            </div>
            {!!d.lines.length && (
              <Table
                heads={['Item', 'Jumlah', purchase ? 'Diterima' : 'Harga', 'Diskon', 'Nilai']}
                nums={[1, 2, 3, 4]}
              >
                {d.lines.map((l, i) => (
                  <tr key={i}>
                    <td>
                      <b>{l.name}</b>
                      <small>
                        {l.code}
                        {l.customRate ? ' · Harga khusus' : ''}
                        {l.note ? ' · ' + l.note : ''}
                      </small>
                      {!!l.length && (
                        <small>
                          {units(l.length)} {l.width ? '× ' + units(l.width) : ''} cm · Tagihan{' '}
                          {units(l.billed)} {l.width ? 'm²' : 'm'}
                        </small>
                      )}
                      {!!l.returnedQ && (
                        <small>
                          Retur {units(l.returnedQ)} {l.pack || l.unit}
                        </small>
                      )}
                      {purchase && (
                        <small>
                          {rp(l.rate)} / {l.pack || l.unit}
                          {l.pack ? ' · Isi ' + units(l.factor) + ' ' + l.unit : ''}
                        </small>
                      )}
                    </td>
                    <td className="num">
                      {units(l.q)} {l.pack || l.unit}
                    </td>
                    <td className="num">
                      {purchase ? units(l.receivedQ) + ' ' + (l.pack || l.unit) : rp(l.rate)}
                    </td>
                    <td className="num">{rp(l.cut)}</td>
                    <td className="num bold">{rp(l.net)}</td>
                  </tr>
                ))}
              </Table>
            )}
            {trade && (
              <dl className="summary-lines plain">
                {d.cut > 0 && (
                  <div>
                    <dt>Diskon</dt>
                    <dd>{rp(d.cut)}</dd>
                  </div>
                )}
                {d.surcharge > 0 && (
                  <div>
                    <dt>Biaya yang dialokasikan</dt>
                    <dd>{rp(d.surcharge)}</dd>
                  </div>
                )}
                {d.expense > 0 && (
                  <div>
                    <dt>Biaya nonperolehan</dt>
                    <dd>{rp(d.expense)}</dd>
                  </div>
                )}
                {d.returns > 0 && (
                  <div>
                    <dt>Retur</dt>
                    <dd>{rp(d.returns)}</dd>
                  </div>
                )}
                {!!d.refundTotal && (
                  <>
                    <div>
                      <dt>Refund terselesaikan</dt>
                      <dd>{rp(d.refunded || 0)}</dd>
                    </div>
                    <div>
                      <dt>Sisa refund</dt>
                      <dd>{rp(d.refundTotal - (d.refunded || 0))}</dd>
                    </div>
                  </>
                )}
                {purchase && (
                  <div>
                    <dt>Nilai diterima</dt>
                    <dd>{rp(d.received)}</dd>
                  </div>
                )}
                {d.advance > 0 && (
                  <div>
                    <dt>{order ? 'DP pelanggan' : 'Uang muka belum terpakai'}</dt>
                    <dd>{rp(d.advance)}</dd>
                  </div>
                )}
                {d.applied > 0 && (
                  <div>
                    <dt>DP yang digunakan</dt>
                    <dd>{rp(d.applied)}</dd>
                  </div>
                )}
                {active && (
                  <div>
                    <dt>Biaya sementara</dt>
                    <dd>{rp(d.wip)}</dd>
                  </div>
                )}
                {done && (
                  <>
                    <div>
                      <dt>HPP tercatat</dt>
                      <dd>{rp(cost)}</dd>
                    </div>
                    <div>
                      <dt>Laba kotor tercatat</dt>
                      <dd>{rp(net - cost)}</dd>
                    </div>
                  </>
                )}
              </dl>
            )}
            {done && !cost && (
              <small>
                Belum ada biaya langsung yang tercatat. Periksa kelengkapan biaya sebelum menilai laba.
              </small>
            )}
            {d.differences && (
              <Table heads={['Item', 'Sistem', 'Fisik', 'Selisih', 'Alasan']}>
                {d.differences.map((s, i) => (
                  <tr key={i}>
                    <td>{s.name}</td>
                    <td>{units(s.system)}</td>
                    <td>{units(s.physical)}</td>
                    <td>{units(s.delta)}</td>
                    <td>{s.reason}</td>
                  </tr>
                ))}
              </Table>
            )}
            {data.bills.map(b => (
              <div className="file-line" key={b.id}>
                <Wallet size={18} />
                <span>
                  <b>
                    {billNames[b.type]} · {b.party}
                  </b>
                  <small>
                    {b.no} · Tempo {shortDate(b.due)} · Terbayar {rp(b.paid)}
                  </small>
                </span>
                <b>{b.left ? rp(b.left) : 'Lunas'}</b>
                {b.left > 0 && (
                  <Button kind="soft" onClick={() => next({ kind: 'finance', action: 'pay', bill: b })}>
                    {incoming(b.type) ? 'Terima' : 'Bayar'}
                  </Button>
                )}
              </div>
            ))}
            {[d.source, d.store, d.tracking, d.invoice, d.reference].some(Boolean) && (
              <small>
                {[
                  d.source,
                  d.store,
                  d.tracking ? 'Resi ' + d.tracking : '',
                  d.invoice ? 'Faktur ' + d.invoice : '',
                  d.reference
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
            {(d.note || d.reason) && <div className="note-text">{d.note || d.reason}</div>}
          </>
        )}
        {tab === 'work' && (
          <>
            {active && (
              <div className="action-row">
                <Button icon={Pencil} onClick={() => action('revision')}>
                  Revisi
                </Button>
                <Button icon={Truck} onClick={() => action('vendor')}>
                  Maklon
                </Button>
                <Button icon={Banknote} onClick={() => action('cost')}>
                  Biaya langsung
                </Button>
                <Button icon={TriangleAlert} onClick={() => action('waste')}>
                  Gagal cetak
                </Button>
              </div>
            )}
            <div className="form-block">
              <h3>{d.designType || 'Brief dan spesifikasi'}</h3>
              <p className="note-text">{d.brief || 'Belum ada brief.'}</p>
            </div>
            <div className="section-heading">
              <h3>Revisi desain</h3>
              <Badge>
                {d.revisions.length} revisi{d.revisionLimit ? ' / ' + d.revisionLimit : ''}
              </Badge>
            </div>
            {d.revisions.map(r => (
              <div className="file-line" key={r.no}>
                <span>
                  <b>{r.note}</b>
                  <small>
                    {r.no} · {shortDate(r.date)}
                  </small>
                </span>
                {rp(r.amount)}
              </div>
            ))}
            <h3>Maklon</h3>
            {!d.vendors.length && <small>Belum ada pekerjaan vendor.</small>}
            {d.vendors.map(v => (
              <div className="file-line" key={v.id}>
                <Truck size={18} />
                <span>
                  <b>
                    {v.party} · {rp(v.fee + v.freight)}
                  </b>
                  <small>
                    {v.no}
                    {v.deadline ? ' · ' + shortDate(v.deadline) : ''} {v.note}
                  </small>
                </span>
                <Stage stage={v.stage} />
                {!['received', 'cancelled'].includes(v.stage) && active && (
                  <Button onClick={() => action('vendorStage', { vendorId: v.id })}>Perbarui</Button>
                )}
              </div>
            ))}
            <h3>Pemakaian bahan</h3>
            {!d.parts.length && <small>Belum ada pemakaian aktual.</small>}
            {d.parts.map(p => (
              <div key={p.id} className="file-line">
                <span>
                  <b>{p.name}</b>
                  <small>
                    {units(p.q)} {p.unit} · {d.lines[p.index].name}
                  </small>
                </span>
                <b>{rp(p.amount)}</b>
              </div>
            ))}
            <h3>Biaya langsung</h3>
            {!d.costs.length && <small>Belum ada biaya langsung yang dicatat.</small>}
            {d.costs.map(c => (
              <div key={c.id} className="file-line">
                <span>
                  <b>
                    {c.type} · {c.party}
                  </b>
                  <small>
                    {c.no} · Dibayar {rp(c.paid)}
                  </small>
                </span>
                <b>{rp(c.amount)}</b>
              </div>
            ))}
          </>
        )}
        {tab === 'history' && (
          <div className="timeline">
            {[...data.events].reverse().map(ev => {
              const cash = data.ledger.filter(
                l => l.eventId === ev.id && state.accounts.some(a => a.cash && a.id === l.account)
              )
              return (
                <div key={ev.id}>
                  <span className="event-dot" />
                  <div>
                    <b>
                      {ev.no} · {titleFor(labels, ev.kind)}
                    </b>
                    <small>
                      {shortDate(ev.date)}
                      {ev.reference ? ' · ' + ev.reference : ''}
                      {ev.journalNo ? ' · ' + ev.journalNo : ''}
                    </small>
                    {ev.reason && <p>{ev.reason}</p>}
                    {ev.note && <p>{ev.note}</p>}
                    {ev.reversedBy && <Badge tone="red">Sudah dibalik</Badge>}
                    {cash.map(c => (
                      <p key={c.id}>
                        {accounts.get(c.account)} · <b>{signed(c.debit - c.credit)}</b>
                      </p>
                    ))}
                  </div>
                  <Button kind="plain" onClick={() => next({ kind: 'audit', id: ev.id, title: ev.no })}>
                    Rincian
                  </Button>
                </div>
              )
            })}
          </div>
        )}
        {tab === 'journal' && (
          <>
            <h3>Jurnal otomatis</h3>
            <Table
              heads={['Nomor', 'Akun', 'Debit', 'Kredit']}
              nums={[2, 3]}
              empty={!data.ledger.length}
              emptyText="Tahap ini belum mempunyai dampak keuangan."
            >
              {data.ledger.map(l => (
                <tr key={l.id}>
                  <td>
                    {l.journalNo}
                    <small>{l.no}</small>
                  </td>
                  <td>
                    {l.account} · {accounts.get(l.account)}
                  </td>
                  <td className="num">{l.debit ? rp(l.debit) : '—'}</td>
                  <td className="num">{l.credit ? rp(l.credit) : '—'}</td>
                </tr>
              ))}
            </Table>
            <h3>Mutasi persediaan</h3>
            <Table
              heads={['Item', 'Awal', 'Perubahan', 'Akhir', 'Nilai akhir']}
              nums={[1, 2, 3, 4]}
              empty={!data.moves.length}
              emptyTitle="Tidak ada mutasi stok"
            >
              {data.moves.map(m => (
                <tr key={m.id}>
                  <td>
                    {m.name}
                    <small>
                      {m.no} · {m.reason}
                    </small>
                  </td>
                  <td className="num">{units(m.start)}</td>
                  <td className="num">{units(m.delta)}</td>
                  <td className="num">
                    {units(m.qty)} {m.unit}
                  </td>
                  <td className="num">{rp(m.value)}</td>
                </tr>
              ))}
            </Table>
          </>
        )}
        {tab === 'files' && <Files doc={d} files={data.files} />}
      </div>
    </DialogBox>
  )
}

export function DetailDialog({ id }: { id: string }) {
  const { data, error } = useData('detail', { id })
  if (!data || error)
    return (
      <DialogBox title="Dokumen">
        <Loading error={error} />
      </DialogBox>
    )
  return <DetailBody data={data} />
}

export function JobAction({ overlay }: { overlay: Overlay }) {
  const { state, transact, back, close } = useBook()
  const d = overlay.doc
  const action = overlay.action!
  const { problem, handle, invalid, clear } = useProblem()
  const firstAccount = state.accounts.find(a => a.active && a.cash)?.id || ''
  const isReturn = ['saleReturn', 'purchaseReturn'].includes(action)
  const cancel = ['cancelOrder', 'cancelPurchase'].includes(action)
  const buying = d?.type === 'purchase'
  const jobLines =
    d?.lines
      .map((l, index) => ({ l, index }))
      .filter(({ l }) =>
        !isReturn
          ? l.kind !== 'goods' && (action !== 'consume' || ['print', 'vendor'].includes(l.kind))
          : l.returnedQ < (buying ? l.receivedQ : l.q)
      ) || []
  const index0 = jobLines[0]?.index ?? 0
  const materials = state.items.filter(i => i.active && i.kind === 'material')
  const stockChoices = action === 'adjust' ? state.stocks.filter(s => s.active) : materials
  const vendor = d?.vendors.find(v => v.id === overlay.data?.vendorId)
  const [v, set] = useState<Record<string, string>>({
    date:
      action === 'reverse' && d?.type === 'opening' && overlay.data?.kind === 'opening' ? d.date : today(),
    due: addDays(7),
    account: firstAccount,
    party: ['vendor', 'cost'].includes(action) ? '' : d?.party || '',
    phone: ['vendor', 'cost'].includes(action) ? '' : d?.phone || '',
    note: '',
    reason: '',
    stage: action === 'vendorStage' ? 'received' : d?.stage === 'new' ? 'processing' : 'ready',
    index: String(index0),
    amount: '',
    reference: action === 'shipment' ? d?.reference || '' : '',
    tracking: d?.tracking || '',
    invoice: d?.invoice || '',
    costType: 'Desain',
    qty: '1',
    value: '',
    paid: action === 'deliver' && d ? String(outstanding(d)) : '',
    itemId: overlay.id || stockChoices[0]?.id || '',
    direction: 'in',
    refund: '',
    partId: '',
    freight: '',
    deadline: ''
  })
  const [approved, approve] = useState(false),
    [damaged, damage] = useState(false)
  const [production, produce] = useState(false),
    [confirmUse, allow] = useState(false)
  const [receipts, receive] = useState(() => d?.lines.map(l => units(l.q - l.receivedQ)) || [])
  const defaults = (d?.lines || []).flatMap((l, index) =>
    l.materials
      .filter(m => !d?.parts.some(p => p.index === index && p.itemId === m.itemId))
      .map(m => ({ index, itemId: m.itemId, qty: units(m.q) }))
  )
  const [parts, edit] = useState<Material[]>(defaults)
  const [id] = useState(crypto.randomUUID())
  const current = d?.lines[Number(v.index)]
  const update = (k: string, s: string) => {
    set(old => ({ ...old, [k]: s }))
    clear()
  }
  function field(key: string, label: string, type = 'text', placeholder = '') {
    return (
      <Input
        label={label}
        name={key}
        type={type}
        value={v[key]}
        onValue={s => update(key, s)}
        placeholder={placeholder}
        error={invalid(key) || invalid(label)}
        inputMode={key === 'qty' ? 'decimal' : undefined}
      />
    )
  }
  const amount = (key: string, label: string) => (
    <Amount label={label} name={key} value={v[key]} error={invalid(key)} onValue={s => update(key, s)} />
  )
  const cash = (label = 'Akun pembayaran') => (
    <CashSelect label={label} value={v.account} onValue={s => update('account', s)} />
  )
  const partyFields = (name: string) => (
    <div className="grid-fields">
      {field('party', name)}
      {field('due', 'Jatuh tempo', 'date')}
    </div>
  )
  const lineField = (title = 'Baris pekerjaan') => (
    <Select label={title} value={v.index} onValue={s => update('index', s)}>
      {jobLines.map(({ l, index }) => (
        <option key={index} value={index}>
          {index + 1}. {l.name}
        </option>
      ))}
    </Select>
  )
  const options = (key: string, label: string, choices: Record<string, string>) => (
    <Select label={label} value={v[key]} onValue={s => update(key, s)}>
      {Object.entries(choices).map(([id, s]) => (
        <option value={id} key={id}>
          {s}
        </option>
      ))}
    </Select>
  )
  const itemSelect = (
    <Select
      label={action === 'adjust' ? 'Item stok' : 'Bahan'}
      value={v.itemId}
      onValue={s => update('itemId', s)}
    >
      {stockChoices.map(s => (
        <option key={s.id} value={s.id}>
          {s.name} · {s.unit}
        </option>
      ))}
    </Select>
  )
  let receiptTotal = 0
  if (action === 'receipt' && d)
    try {
      receiptTotal = d.lines.reduce((s, l, i) => {
        const qty = quantity(receipts[i], 'qty', true)
        return s + portion(l.net, l.receivedQ, qty, l.q) + portion(l.expense || 0, l.receivedQ, qty, l.q)
      }, 0)
    } catch {
      receiptTotal = 0
    }
  const receiptLeft = receiptTotal - (d?.advance || 0)
  const costValue = vendor ? vendor.fee + vendor.freight : Number(v.amount || 0)
  const remaining = d ? outstanding(d) : 0
  let credit = 0
  if (isReturn && current)
    try {
      credit = portion(current.net, current.returnedQ, quantity(v.qty), current.q)
    } catch {}
  const submit = () => {
    try {
      const payload: Bag = {
        ...v,
        ...overlay.data,
        docId: d?.id,
        version: d?.version,
        index: Number(v.index),
        approved,
        damaged,
        production,
        correctError: confirmUse
      }
      if (action === 'receipt') {
        payload.receipts = receipts
          .map((qty, index) => ({ qty, index }))
          .filter(r => quantity(r.qty, 'qty', true) > 0)
        if (receiptLeft <= 0) payload.paid = '0'
      }
      if (action === 'consume') payload.materials = parts
      if (action === 'deliver') payload.noMaterials = confirmUse
      void transact(action, payload, { id, detail: true }).catch(handle)
    } catch (e) {
      handle(e)
    }
  }
  return (
    <DialogBox
      title={titleFor(labels, action)}
      sub={overlay.data?.previousNo ? 'Pengganti ' + String(overlay.data.previousNo) : d?.no}
      wide={action === 'consume' || action === 'receipt'}
      back={!!d}
      footer={
        <FormButtons
          text={action === 'reverse' ? 'Konfirmasi pembalikan' : cancel ? 'Batalkan pesanan' : 'Konfirmasi'}
          danger={action === 'reverse' || cancel}
          onCancel={d ? back : close}
        />
      }
    >
      <form
        id="edit"
        noValidate
        className="stack"
        onSubmit={e => {
          e.preventDefault()
          submit()
        }}
      >
        {field('date', 'Tanggal', 'date')}
        {action === 'stage' &&
          options(
            'stage',
            'Tahap pekerjaan',
            Object.fromEntries(openStages.filter(s => s !== d?.stage).map(s => [s, titleFor(stageNames, s)]))
          )}
        {action === 'consume' && (
          <>
            <Notice>
              Jumlah di bawah adalah pemakaian baru. Bahan yang sudah dicatat tidak akan keluar lagi saat
              penyerahan.
            </Notice>
            {!jobLines.length && <Notice tone="warn">Tidak ada baris cetak atau maklon.</Notice>}
            {jobLines.map(({ l, index }) => (
              <div className="form-block" key={index}>
                <h3>
                  {l.name} · {units(l.q)} {l.unit}
                </h3>
                <MaterialRows
                  items={state.items}
                  stocks={state.stocks}
                  value={parts.filter(p => p.index === index)}
                  index={index}
                  set={arr => edit(all => [...all.filter(p => p.index !== index), ...arr])}
                />
              </div>
            ))}
          </>
        )}
        {action === 'advance' && (
          <>
            <div className="amount-banner">
              <span>Sisa pembayaran</span>
              <b>{rp(remaining)}</b>
            </div>
            {amount('paid', buying ? 'Nominal uang muka' : 'Nominal DP')}
            {cash(buying ? 'Akun pembayaran' : 'Akun penerimaan')}
            {field('reference', 'Referensi (opsional)')}
          </>
        )}
        {action === 'deliver' && d && (
          <>
            <div className="amount-banner">
              <div>
                <b>{d.party || d.title || d.no}</b>
                <small>DP diterima {rp(d.advance)}</small>
              </div>
              <strong>{rp(remaining)}</strong>
            </div>
            <Notice>
              Penyerahan mengakui pendapatan dan memindahkan biaya produksi ke HPP. Tindakan ini berlaku satu
              kali.
            </Notice>
            {defaults.length > 0 && (
              <div className="stack tight">
                <Notice tone="warn">
                  Belum ada pemakaian untuk{' '}
                  {defaults.map(m => state.items.find(i => i.id === m.itemId)?.name).join(', ')}. Kembali ke
                  rincian untuk mencatat bahan.
                </Notice>
                <Toggle
                  checked={confirmUse}
                  onValue={allow}
                  label="Saya sudah memeriksa dan bahan tersebut memang tidak digunakan."
                />
              </div>
            )}
            {amount('paid', 'Pembayaran tambahan')}
            {Number(v.paid) > 0 && cash('Akun penerimaan')}
            {remaining > Number(v.paid) && (
              <>
                {partyFields('Nama pihak')}
                {field('phone', 'Telepon (opsional)')}
                <Notice>Sisa piutang {rp(remaining - Number(v.paid))}</Notice>
              </>
            )}
          </>
        )}
        {action === 'shipment' && d && (
          <>
            <Notice>
              Resi dan faktur dapat diperbarui selama masih ada barang yang belum datang. Catat jumlah saat
              barang diterima.
            </Notice>
            {field('tracking', 'Nomor resi')}
            {field('invoice', 'Faktur penjual')}
            {field('reference', 'Nomor pesanan')}
          </>
        )}
        {action === 'receipt' && d && (
          <>
            <Table heads={['Item', 'Dipesan', 'Sudah diterima', 'Kiriman ini']} nums={[1, 2, 3]}>
              {d.lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    {l.name}
                    <small>{l.pack || l.unit}</small>
                  </td>
                  <td className="num">{units(l.q)}</td>
                  <td className="num">{units(l.receivedQ)}</td>
                  <td className="num">
                    <input
                      className="short-input"
                      aria-label={'Terima ' + l.name}
                      value={receipts[i]}
                      disabled={l.receivedQ === l.q}
                      inputMode="decimal"
                      onChange={e => receive(s => s.map((p, j) => (i === j ? e.target.value : p)))}
                    />
                  </td>
                </tr>
              ))}
            </Table>
            <dl className="summary-lines plain">
              <div>
                <dt>Nilai penerimaan</dt>
                <dd>{rp(receiptTotal)}</dd>
              </div>
              <div>
                <dt>Uang muka terpakai</dt>
                <dd>{rp(Math.min(receiptTotal, d.advance))}</dd>
              </div>
              <div>
                <dt>Sisa uang muka</dt>
                <dd>{rp(Math.max(0, -receiptLeft))}</dd>
              </div>
              <div>
                <dt>Perlu dibayar</dt>
                <dd>{rp(Math.max(0, receiptLeft))}</dd>
              </div>
            </dl>
            {receiptLeft > 0 && (
              <>
                <div className="grid-fields">
                  {amount('paid', 'Pembayaran sekarang')}
                  {cash()}
                </div>
                <Button kind="plain" onClick={() => update('paid', String(receiptLeft))}>
                  Bayar penuh {rp(receiptLeft)}
                </Button>
                {Number(v.paid) < receiptLeft && partyFields('Nama kreditur')}
              </>
            )}
          </>
        )}
        {action === 'revision' && (
          <>
            {lineField()}
            {amount('amount', 'Biaya tambahan (opsional)')}
            {Number(v.amount) > 0 && (
              <Toggle label="Biaya disetujui pemesan" checked={approved} onValue={approve} />
            )}
            {!!d?.revisionLimit && d.revisions.length >= d.revisionLimit && (
              <Notice tone="warn">Batas revisi telah tercapai.</Notice>
            )}
          </>
        )}
        {action === 'vendor' && (
          <>
            {lineField()}
            {field('party', 'Nama vendor')}
            <div className="grid-fields">
              {amount('amount', 'Biaya jasa')}
              {amount('freight', 'Ongkir langsung')}
            </div>
            {field('deadline', 'Tenggat vendor', 'date')}
            <Notice>Biaya dicatat setelah hasil vendor diterima.</Notice>
          </>
        )}
        {action === 'vendorStage' && vendor && (
          <>
            <div className="amount-banner">
              <b>{vendor.party}</b>
              <strong>{rp(costValue)}</strong>
            </div>
            {options('stage', 'Status vendor', {
              processing: 'Dikerjakan',
              shipping: 'Dalam pengiriman',
              received: 'Diterima',
              cancelled: 'Dibatalkan'
            })}
          </>
        )}
        {action === 'cost' && (
          <>
            {lineField()}
            {options(
              'costType',
              'Jenis biaya',
              Object.fromEntries(['Desain', 'Finishing', 'Tenaga langsung', 'Lainnya'].map(s => [s, s]))
            )}
            {field('party', 'Nama pihak')}
            {amount('amount', 'Biaya langsung')}
          </>
        )}
        {(action === 'cost' || (action === 'vendorStage' && v.stage === 'received')) && (
          <>
            <div className="grid-fields">
              {amount('paid', 'Dibayar sekarang')}
              {cash()}
            </div>
            <Button kind="plain" onClick={() => update('paid', String(costValue || 0))}>
              Bayar penuh
            </Button>
            {Number(v.paid) < costValue && field('due', 'Jatuh tempo utang', 'date')}
          </>
        )}

        {isReturn && (
          <>
            {lineField('Item retur')}
            {current ? (
              <>
                <small>
                  Tersedia untuk retur {units((buying ? current.receivedQ : current.q) - current.returnedQ)}{' '}
                  {current.pack || current.unit}
                </small>
                {field('qty', 'Jumlah retur')}
                {!buying && current.kind === 'goods' && (
                  <Toggle
                    checked={damaged}
                    onValue={damage}
                    label="Barang rusak"
                    hint="Biaya dialihkan menjadi kerugian, tanpa menambah stok."
                  />
                )}
                <div className="amount-banner">
                  <b>Nilai retur</b>
                  <strong>{rp(credit)}</strong>
                </div>
                <small>Tagihan dikurangi lebih dahulu. Selisih menjadi refund.</small>
              </>
            ) : (
              <Notice tone="warn">Tidak ada item yang dapat diretur.</Notice>
            )}
          </>
        )}
        {cancel && d && (
          <>
            <Notice tone="warn">
              {buying
                ? 'Hanya sisa yang belum diterima yang dibatalkan.'
                : 'Bahan yang telah dipakai tidak kembali ke stok. Biaya produksi ' +
                  rp(d.wip) +
                  ' akan menjadi kerugian.'}
            </Notice>
            <div className="amount-banner">
              <b>Uang muka tersisa</b>
              <strong>{rp(d.advance)}</strong>
            </div>
          </>
        )}
        {(isReturn || (cancel && !!d?.advance)) && (
          <>
            {amount('refund', buying ? 'Refund diterima sekarang' : 'Refund dibayar sekarang')}
            {Number(v.refund) > 0 && cash(buying ? 'Akun penerimaan' : 'Akun pembayaran')}
            {partyFields('Pihak refund (opsional)')}
            <small>Jumlah yang belum dikembalikan masuk ke Utang &amp; piutang.</small>
          </>
        )}
        {action === 'adjust' && (
          <>
            {itemSelect}
            {options('direction', 'Jenis penyesuaian', { in: 'Masuk', out: 'Keluar / rusak / hilang' })}
            {field('qty', 'Jumlah dalam satuan dasar')}
            {v.direction === 'in' && amount('value', 'Nilai penambahan total')}
          </>
        )}
        {action === 'waste' && (
          <>
            {!!d?.parts.length && (
              <Select label="Sumber bahan" value={v.partId} onValue={s => update('partId', s)}>
                <option value="">Bahan tambahan dari stok</option>
                {d.parts
                  .filter(p => p.q > p.wasteQ)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} · sudah keluar {units(p.q - p.wasteQ)} {p.unit}
                    </option>
                  ))}
              </Select>
            )}
            {v.partId ? (
              <Notice>Bahan ini sudah dikeluarkan. Hanya biaya yang akan diklasifikasi ulang.</Notice>
            ) : (
              itemSelect
            )}
            {field('qty', 'Jumlah bahan')}
            {d && (jobOpen(d) || !!v.partId) && (
              <Toggle
                label="Bebankan ke biaya produksi"
                hint="Jika tidak dipilih, biaya menjadi kerugian bahan."
                checked={production}
                onValue={produce}
              />
            )}
            {production && !v.partId && lineField()}
          </>
        )}
        {action === 'reverse' && (
          <>
            <Notice tone="warn">
              Transaksi {String(overlay.data?.original)} akan dibalik dengan jurnal dan mutasi lawan. Dokumen
              asli tetap tersedia di riwayat.
            </Notice>
            {['consume', 'waste'].includes(String(overlay.data?.kind)) && (
              <Toggle
                label="Pemakaian salah dicatat. Bahan ini sebenarnya tidak terpakai."
                checked={confirmUse}
                onValue={allow}
              />
            )}
          </>
        )}
        {(isReturn || cancel || ['waste', 'adjust', 'reverse'].includes(action)) && (
          <Input
            name="reason"
            label={action === 'waste' ? 'Penyebab gagal cetak' : 'Alasan'}
            placeholder={action === 'waste' ? 'Warna, ukuran, uji cetak…' : 'Tuliskan alasan'}
            value={v.reason}
            onValue={s => update('reason', s)}
          />
        )}
        <Area
          label={action === 'revision' ? 'Catatan revisi' : 'Catatan (opsional)'}
          name="note"
          value={v.note}
          rows={2}
          onValue={s => update('note', s)}
        />
        <Notice tone="bad">{problem.message}</Notice>
      </form>
    </DialogBox>
  )
}
