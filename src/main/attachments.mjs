import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  constants,
  openSync,
  readSync,
  closeSync,
  readFileSync
} from 'node:fs'
import { basename, join, dirname, extname, isAbsolute } from 'node:path'
import { uuidPattern } from '../domain/book.mjs'
import { check, today, choice, str } from '../domain/numbers.mjs'

const types = {
  logo: ['png', 'jpg', 'jpeg'],
  product: ['png', 'jpg', 'jpeg'],
  proof: ['pdf', 'png', 'jpg', 'jpeg'],
  job: ['pdf', 'png', 'jpg', 'jpeg', 'svg', 'cdr', 'psd', 'ai', 'zip']
}
const folders = { logo: 'images', product: 'images', proof: 'attachments', job: 'jobs' }
export const limits = { logo: 5, product: 12, proof: 30, job: 512 }
export const extensionsFor = scope => types[choice(scope, Object.keys(types))]

export function checkPath(file) {
  check(
    typeof file === 'string' && isAbsolute(file) && !/^(\\\\|\/\/)/.test(file) && !file.includes('\0'),
    'Pilih berkas di penyimpanan lokal atau media eksternal.'
  )
  return file
}

export function fileKey(record) {
  const { id, scope, ext } = record
  check(
    typeof id === 'string' && uuidPattern.test(id) && extensionsFor(scope).includes(ext),
    'Identitas atau jenis lampiran tidak valid.'
  )
  return folders[scope] + '/' + id + '.' + ext
}

export function verifyFile(file, record) {
  checkPath(file)
  const info = lstatSync(file)
  const allowed = extensionsFor(record.scope)
  check(
    info.isFile() && !info.isSymbolicLink() && info.size > 0 && info.size <= limits[record.scope] * 1024 ** 2,
    'Jenis atau ukuran lampiran tidak didukung.'
  )
  const ext = extname(file).slice(1).toLowerCase()
  check(allowed.includes(ext) && ext === record.ext, 'Ekstensi lampiran berbeda.')
  const fd = openSync(file, 'r')
  const buf = Buffer.alloc(1024)
  try {
    readSync(fd, buf, 0, buf.length, 0)
  } finally {
    closeSync(fd)
  }
  const head = buf.toString('latin1')
  const accept = {
    png: buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    jpg: buf[0] === 255 && buf[1] === 216 && buf[2] === 255,
    pdf: head.startsWith('%PDF-'),
    zip: ['504b0304', '504b0506'].includes(buf.subarray(0, 4).toString('hex')),
    svg: /<svg[\s>]/i.test(head) && !/<script\b/i.test(head),
    psd: head.startsWith('8BPS'),
    cdr: head.startsWith('RIFF') || head.startsWith('PK'),
    ai: head.startsWith('%PDF-') || head.startsWith('%!PS-Adobe')
  }
  check(accept[ext === 'jpeg' ? 'jpg' : ext], 'Isi berkas tidak sesuai dengan ekstensi .' + ext + '.')
  return info.size
}

export function resolveFile(live, item) {
  const key = fileKey(item)
  if (item.linked) return item.link ? checkPath(item.link) : null
  return join(live, key)
}

export function attachmentViews(db, live, target) {
  return db.list('attachments', { target }, { reverse: true }).map(item => {
    const file = resolveFile(live, item)
    const available = !!file && existsSync(file)
    const thumbnail =
      available && ['logo', 'product'].includes(item.scope)
        ? 'data:image/' +
          (item.ext === 'png' ? 'png' : 'jpeg') +
          ';base64,' +
          readFileSync(file).toString('base64')
        : ''
    return {
      id: item.id,
      name: item.name,
      scope: item.scope,
      size: item.size,
      linked: item.linked,
      missing: !available,
      thumbnail
    }
  })
}

export function saveFile(db, live, file, input) {
  const before = input.relink ? db.get('attachments', input.relink) : null
  const scope = before ? before.scope : choice(input.scope, Object.keys(types))
  const target = before?.target || str(input.target, 'Tujuan', true, 80)
  const table = scope === 'logo' ? 'settings' : scope === 'product' ? 'items' : 'docs'
  const parent = db.get(table, target)
  check(
    parent && (scope !== 'logo' || target === 'profile') && (scope !== 'job' || parent.type === 'order'),
    'Tujuan lampiran tidak tersedia.'
  )
  check(!input.relink || (before && scope === 'job'), 'Tautan tidak tersedia.')
  const linked = scope === 'job' && (input.linked === true || !!before)
  const ext = extname(file).slice(1).toLowerCase()
  const record = {
    id: before?.id || randomUUID(),
    target,
    scope,
    ext,
    linked,
    link: linked ? file : '',
    name: basename(file),
    at: new Date().toISOString()
  }
  check(!before || before.ext === ext, 'Pilih berkas dengan ekstensi yang sama.')
  record.size = verifyFile(file, record)
  const copy = join(live, fileKey(record))
  if (!linked) {
    mkdirSync(dirname(copy), { recursive: true })
    copyFileSync(file, copy, constants.COPYFILE_EXCL)
  }
  try {
    db.transaction(() => {
      db.put('attachments', record)
      db.put('audit', {
        id: randomUUID(),
        date: today(),
        at: record.at,
        action: before ? 'relink' : 'attach',
        target,
        before: before?.name,
        after: record.name
      })
    })
  } catch (e) {
    if (!linked) rmSync(copy, { force: true })
    throw e
  }
  return { id: record.id }
}

export function jobEstimate(db, live) {
  let count = 0,
    bytes = 0,
    linked = 0,
    missing = 0
  for (const file of db.list('attachments', { scope: 'job' })) {
    count++
    if (file.linked) linked++
    try {
      const path = resolveFile(live, file)
      bytes += verifyFile(path, file)
    } catch {
      missing++
    }
  }
  return { count, bytes, linked, missing }
}
