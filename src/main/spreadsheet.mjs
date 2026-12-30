import { readFileSync, lstatSync } from 'node:fs'
import { check, units } from '../domain/numbers.mjs'
import { kinds, methods, product } from '../domain/pricing.mjs'
import { checkPath } from './attachments.mjs'
import { unzipSync } from 'fflate'
import ExcelJS from 'exceljs'

const keys = [
  'code',
  'name',
  'kind',
  'unit',
  'method',
  'category',
  'barcode',
  'rate',
  'cost',
  'min',
  'pack',
  'factor',
  'ink',
  'step',
  'minSize',
  'minPrice',
  'note',
  'active',
  'components'
]
const columns = [
  'Kode',
  'Nama',
  'Jenis',
  'Satuan',
  'Metode',
  'Kategori',
  'Barcode',
  'Harga jual',
  'Harga beli',
  'Stok minimum',
  'Kemasan',
  'Isi kemasan',
  'Estimasi tinta',
  'Pembulatan cm',
  'Minimum ukuran',
  'Harga minimum',
  'Deskripsi',
  'Aktif',
  'Komposisi JSON'
]

export function catalogTable(items, catalog = items) {
  const byId = new Map(catalog.map(i => [i.id, i.code]))
  return {
    title: 'Katalog',
    columns,
    money: [7, 8, 12, 15],
    numbers: [9, 11, 13, 14],
    rows: items.map(i => [
      i.code,
      i.name,
      kinds[i.kind],
      i.unit,
      methods[i.method],
      i.category,
      i.barcode,
      i.rate,
      i.cost,
      units(i.min),
      i.pack,
      units(i.factor),
      i.ink,
      units(i.step),
      units(i.minSize),
      i.minPrice,
      i.note,
      i.active ? 'Ya' : 'Tidak',
      i.parts.length
        ? JSON.stringify(i.parts.map(p => ({ code: byId.get(p.itemId), qty: units(p.q), bySize: p.bySize })))
        : ''
    ])
  }
}

export async function workbookBuffer(table) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(table.title.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.addRow(table.columns)
  ws.addRows(table.rows)
  ws.getRow(1).height = 25
  ws.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF086B63' } }
    cell.alignment = { vertical: 'middle' }
  })
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: table.columns.length } }
  ws.columns.forEach((c, i) => {
    c.width = Math.min(
      52,
      Math.max(
        14,
        table.columns[i].length + 4,
        ...table.rows.slice(0, 200).map(r => String(r[i] ?? '').length + 3)
      )
    )
    if (table.money.includes(i)) {
      c.numFmt = '"Rp"#,##0;[Red]-"Rp"#,##0'
      c.width = Math.max(c.width, 20)
    }
  })
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function validateZip(bytes) {
  let count = 0,
    size = 0
  const names = new Set()
  unzipSync(bytes, {
    filter: e => {
      count++
      size += e.originalSize
      check(
        Number.isSafeInteger(size) &&
          count <= 350 &&
          size < 40 * 1024 ** 2 &&
          e.originalSize < 20 * 1024 ** 2 &&
          !e.name.startsWith('/') &&
          !e.name.includes('..') &&
          !e.name.includes('\\') &&
          !names.has(e.name) &&
          !/(?:vbaProject|externalLinks|embeddings|oleObject)/i.test(e.name),
        'Paket Excel tidak aman atau terlalu besar.'
      )
      names.add(e.name)
      return false
    }
  })
  check(names.has('xl/workbook.xml') && names.has('[Content_Types].xml'), 'Pilih berkas Excel .xlsx.')
}

function canonical(map, value) {
  return Object.keys(map).find(k => [map[k], k].some(x => x.toLowerCase() === value.toLowerCase())) || value
}

export async function previewWorkbook(db, file) {
  checkPath(file)
  const meta = lstatSync(file)
  check(
    meta.isFile() && meta.size > 0 && meta.size < 8 * 1024 ** 2 && /\.xlsx$/i.test(file),
    'Pilih berkas XLSX di bawah 8 MB.'
  )
  const bytes = readFileSync(file)
  validateZip(bytes)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(bytes, {
    ignoreNodes: [
      'drawing',
      'dataValidations',
      'conditionalFormatting',
      'sheetProtection',
      'picture',
      'hyperlinks'
    ]
  })
  const sheet = wb.worksheets[0]
  check(
    sheet && sheet.rowCount >= 2 && sheet.rowCount <= 10001 && sheet.columnCount <= keys.length,
    'Berkas harus memuat 1 sampai 10.000 item.'
  )
  check(
    sheet.columnCount >= 5 &&
      columns.slice(0, sheet.columnCount).every(
        (v, i) =>
          sheet
            .getRow(1)
            .getCell(i + 1)
            .text.trim() === v
      ),
    'Gunakan urutan kolom dari ekspor katalog.'
  )
  const rows = [],
    existing = db.list('items'),
    byCode = new Map(existing.map(x => [x.code, x]))
  const codes = new Set(byCode.keys()),
    barcodes = new Set(existing.map(x => x.barcode).filter(Boolean))
  const indexes = Array.from({ length: sheet.rowCount - 1 }, (_, index) => index + 2)
  // Material codes can be referenced even when they are below the finished
  // product on the sheet. Preview never allocates real identifiers.
  const material = i => canonical(kinds, sheet.getRow(i).getCell(3).text.trim()) === 'material'
  const byId = new Map(existing.map(x => [x.id, x]))
  const order = [...indexes.filter(material), ...indexes.filter(i => !material(i))]
  for (const i of order) {
    const row = sheet.getRow(i)
    if (!row.hasValues) continue
    const record = { line: i, code: '', name: '', error: '', data: null }
    try {
      const item = {}
      for (const [idx, k] of keys.entries()) {
        const v = row.getCell(idx + 1).value
        check(
          v == null || ['number', 'string'].includes(typeof v),
          'Sel formula, tautan, atau format khusus tidak didukung.'
        )
        item[k] = String(v ?? '').trim()
      }
      item.code = item.code.toUpperCase()
      record.code = item.code
      record.name = item.name
      check(!codes.has(item.code), 'Kode duplikat.')
      check(!item.barcode || !barcodes.has(item.barcode), 'Barcode duplikat.')
      item.kind = canonical(kinds, item.kind)
      item.method = canonical(methods, item.method)
      check(['', 'ya', 'tidak'].includes(item.active.toLowerCase()), 'Kolom Aktif diisi Ya atau Tidak.')
      item.active = item.active.toLowerCase() !== 'tidak'
      if (item.components) {
        const parts = JSON.parse(item.components)
        check(Array.isArray(parts), 'Periksa komposisi JSON.')
        item.parts = parts.map(p => {
          const ref = byCode.get(String(p.code).trim().toUpperCase())
          check(ref?.kind === 'material', 'Bahan komposisi tidak ada. Kode ' + p.code)
          return { itemId: ref.id, code: ref.code, qty: p.qty, bySize: p.bySize === true }
        })
      }
      const checked = { ...product(item, null, id => byId.get(id)), id: 'preview:' + i }
      byId.set(checked.id, checked)
      byCode.set(checked.code, checked)
      codes.add(item.code)
      if (item.barcode) barcodes.add(item.barcode)
      record.data = item
    } catch (e) {
      record.error = e.userError ? e.message : 'Cek isi dan format data di baris ini.'
    }
    rows.push(record)
  }
  check(rows.length > 0, 'Tidak ada data item.')
  return rows.sort((a, b) => a.line - b.line)
}
