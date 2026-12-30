import { check, today, units } from '../domain/numbers.mjs'
import { stageNames, labels, billNames } from '../domain/accounts.mjs'
import { paymentState, outstanding, allocatedPayment } from '../domain/trade-report.mjs'

export function rupiah(n) {
  return (n < 0 ? '−' : '') + 'Rp' + Math.abs(n || 0).toLocaleString('id-ID')
}

export function escapeText(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
}

export function csv(table) {
  const cell = v => {
    const s = v == null ? '' : String(v)
    const prefix = typeof v === 'string' && /^[\s\u0000-\u001f]*[=+\-@]/.test(s) ? "'" : ''
    return '"' + prefix + s.replace(/"/g, '""') + '"'
  }
  return '\uFEFF' + [table.columns, ...table.rows].map(r => r.map(cell).join(';')).join('\r\n') + '\r\n'
}

function frame(profile, heading, subtitle, content, logo = '', wide = false) {
  const h = escapeText
  return (
    '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">' +
    '<style>@page{size:A4 ' +
    (wide ? 'landscape' : 'portrait') +
    ';margin:14mm}' +
    '*{box-sizing:border-box}body{margin:0;font:11px/1.6 Arial,sans-serif;color:#1c3039}' +
    'header{display:flex;justify-content:space-between;gap:20px;align-items:center;padding:0 0 18px;border-bottom:2px solid #087c71}' +
    'header img{max-width:74px;max-height:60px;object-fit:contain}header div:first-of-type{flex:1}header div:last-child{text-align:right}' +
    'h1,h2,h3{margin:0;color:#102a33}h1{font-size:19px}h2{font-size:16px}p{margin:7px 0;white-space:pre-wrap;overflow-wrap:anywhere}' +
    'table{border-spacing:0;border-collapse:collapse;width:100%;margin:18px 0;font-size:' +
    (wide ? 9 : 11) +
    'px}' +
    'th,td{border-bottom:1px solid #d5dfdf;padding:7px 5px;text-align:left;vertical-align:top;overflow-wrap:anywhere}' +
    'tr{break-inside:avoid}th{background:#e8f5f2}small{display:block;color:#45585f;margin-top:3px}thead{display:table-header-group}' +
    '.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;overflow-wrap:normal}.totals{margin-left:auto;width:55%;break-inside:avoid}' +
    '.totals p{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid #d5dfdf;padding-bottom:4px}.big{font-size:14px;color:#00665f}' +
    (wide
      ? 'table{table-layout:fixed;font-size:8.5px}table .num{white-space:normal;overflow-wrap:anywhere}th,td{padding:5px 3px}'
      : '') +
    'footer{margin-top:28px;padding-top:8px;border-top:1px solid #c9d4d3;color:#54646c;font-size:10px}</style></head><body>' +
    '<header>' +
    (logo ? '<img alt="" src="' + h(logo) + '">' : '') +
    '<div><h1>' +
    h(profile.name) +
    '</h1>' +
    h(profile.address) +
    (profile.phone ? '<br>' + h(profile.phone) : '') +
    '</div><div><h2>' +
    h(heading) +
    '</h2>' +
    h(subtitle) +
    '</div></header>' +
    content +
    '<footer>BukuUsaha &nbsp; · &nbsp; ' +
    h(profile.name) +
    ' &nbsp; · &nbsp; Dicetak ' +
    today() +
    '</footer></body></html>'
  )
}

export function reportHtml(profile, table, logo) {
  const h = escapeText
  function cell(tag, i, x) {
    const numeric = table.money.includes(i) || table.numbers.includes(i)
    const value = tag === 'td' && table.money.includes(i) && typeof x === 'number' ? rupiah(x) : x
    return '<' + tag + (numeric ? ' class="num"' : '') + '>' + h(value) + '</' + tag + '>'
  }
  const content =
    '<table><thead><tr>' +
    table.columns.map((c, i) => cell('th', i, c)).join('') +
    '</tr></thead><tbody>' +
    table.rows.map(row => '<tr>' + row.map((x, i) => cell('td', i, x)).join('') + '</tr>').join('') +
    '</tbody></table>'
  return frame(
    profile,
    table.title,
    table.from + ' – ' + table.until,
    content,
    logo,
    table.columns.length > 6
  )
}

export function invoiceHtml(db, docId, logo, billId) {
  const d = db.get('docs', docId)
  const profile = db.get('settings', 'profile')
  const h = escapeText
  check(d && profile, 'Dokumen tidak ditemukan.')
  const bill = billId ? db.get('bills', billId) : null
  check(!billId || (bill?.docId === docId && !bill.void), 'Tagihan tidak sesuai.')
  const events = db.list('events', { docId })
  const cash = db.list('ledger', { docId }).filter(l => l.cash)
  const names = Object.fromEntries(db.list('accounts').map(a => [a.id, a.name]))
  const invoice = ['sale', 'order'].includes(d.type) && d.stage === 'delivered'
  const title = bill ? billNames[bill.type] : invoice ? 'Bukti penjualan' : labels[d.type]
  const total = (label, value, big = false) =>
    '<p><span>' + h(label) + '</span><b' + (big ? ' class="big"' : '') + '>' + h(rupiah(value)) + '</b></p>'
  const table = (cols, rows) =>
    '<table><thead><tr>' +
    cols.map(c => '<th>' + h(c) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table>'
  let html =
    '<p>' +
    h(bill?.date || d.deliveryDate || d.date) +
    ' &nbsp; · &nbsp; ' +
    h(bill ? (bill.left ? 'Belum lunas' : 'Lunas') : stageNames[d.stage]) +
    (!bill && paymentState(d) !== '—' ? ' &nbsp; · &nbsp; ' + h(paymentState(d)) : '') +
    '</p>'
  if (d.party || bill?.party)
    html += '<p><b>' + h(bill?.party || d.party) + '</b> &nbsp; ' + h(bill?.phone || d.phone) + '</p>'
  if (bill) {
    html += '<p>Referensi ' + h(d.no) + ' · Jatuh tempo ' + h(bill.due) + '</p>'
    html +=
      '<div class="totals">' +
      total('Nilai tagihan', bill.amount) +
      total('Penyesuaian', bill.adjusted) +
      total('Terbayar', bill.paid) +
      total('Sisa', bill.left, true) +
      '</div>'
  } else {
    if (d.lines.length)
      html += table(
        ['Rincian', 'Jumlah', 'Tarif', 'Diskon', 'Nilai'],
        d.lines.map(
          l =>
            '<tr><td>' +
            h(l.name) +
            (l.note ? '<small>' + h(l.note) + '</small>' : '') +
            (l.length
              ? '<small>' +
                units(l.length) +
                (l.width ? ' × ' + units(l.width) : '') +
                ' cm · ' +
                units(l.billed) +
                (l.width ? ' m²' : ' m') +
                '</small>'
              : '') +
            (l.extra ? '<small>Tambahan ' + rupiah(l.extra) + '</small>' : '') +
            (l.add ? '<small>Alokasi biaya ' + rupiah(l.add) + '</small>' : '') +
            '</td><td class="num">' +
            units(l.q) +
            ' ' +
            h(l.pack || l.unit) +
            '</td><td class="num">' +
            rupiah(l.rate) +
            '</td><td class="num">' +
            rupiah(l.cut) +
            '</td><td class="num">' +
            rupiah(l.net) +
            '</td></tr>'
        )
      )
    const value = d.total - d.returns - (d.cancelled || 0)
    html +=
      '<div class="totals">' +
      (d.lines.length
        ? total('Subtotal', d.gross) +
          total('Diskon', -d.cut) +
          total('Biaya tambahan', d.surcharge + (d.expense || 0))
        : '') +
      (d.returns ? total('Retur', -d.returns) : '') +
      (d.cancelled ? total('Dibatalkan', -d.cancelled) : '') +
      total('Total', value, true)
    if (['sale', 'order', 'purchase'].includes(d.type)) {
      html +=
        total('Dibayar', allocatedPayment(d)) +
        (d.change ? total('Kembalian', d.change) : '') +
        total('Sisa', outstanding(d), true)
      if (d.refundTotal)
        html +=
          total('Refund terselesaikan', d.refunded || 0) +
          total('Sisa refund', d.refundTotal - (d.refunded || 0))
    }
    html += '</div>'
    if (d.due) html += '<p>Jatuh tempo ' + h(d.due) + '</p>'
  }
  // Only customer-side payments belong on an invoice for a mixed job.
  const customer = ['sale', 'order'].includes(d.type)
  const validPayments = new Set(
    events
      .filter(e => {
        if (e.reversedBy || e.kind === 'reverse') return false
        if (bill) return e.details.billId === bill.id
        if (!customer) return true
        if (e.kind === 'pay') return ['ar', 'toBuyer'].includes(db.get('bills', e.details.billId)?.type)
        return ['sale', 'order', 'advance', 'deliver', 'saleReturn', 'cancelOrder'].includes(e.kind)
      })
      .map(e => e.id)
  )
  const lines = cash.filter(l => validPayments.has(l.eventId))
  if (lines.length)
    html +=
      '<h3>Riwayat pembayaran</h3>' +
      table(
        ['Tanggal', 'Referensi', 'Akun', 'Jumlah'],
        lines.map(
          l =>
            '<tr><td>' +
            h(l.date) +
            '</td><td>' +
            h(l.no) +
            '</td><td>' +
            h(names[l.account]) +
            '</td><td class="num">' +
            rupiah(l.debit - l.credit) +
            '</td></tr>'
        )
      )
  if (d.note && d.type !== 'order' && !bill) html += '<p>' + h(d.note) + '</p>'
  if (invoice) html += '<p>Terima kasih atas pesanan Anda.</p>'
  return frame(profile, title, bill?.no || d.no, html, logo)
}
