import {
  readFileSync,
  writeFileSync,
  readdirSync,
  createReadStream,
  statSync,
  openSync,
  readSync,
  closeSync
} from 'node:fs'
import { join, basename, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { extractFile, listPackage } from '@electron/asar'

const target = process.argv[2]
assert.ok(['win', 'linux'].includes(target), 'Gunakan opsi win atau linux.')
const win = target === 'win'
const root = join('release', target + '-unpacked')
const asar = join(root, 'resources', 'app.asar')
const app = join(root, win ? 'BukuUsaha.exe' : 'bukuusaha')
const appVersion = JSON.parse(readFileSync('package.json', 'utf8')).version
const files = listPackage(asar).map(x => x.replaceAll('\\', '/').replace(/^\//, ''))
const get = p => extractFile(asar, p.replaceAll('/', sep))
const pkg = JSON.parse(get('package.json').toString())
assert.equal(pkg.version, appVersion)
assert.equal(pkg.main, 'src/main/index.mjs')
const renderer = files.filter(f => f.startsWith('out/assets/'))
assert.ok(
  renderer.some(x => x.endsWith('.woff2')),
  'Font lokal hilang.'
)
assert.ok(
  renderer.some(x => x.endsWith('.css')),
  'Tata letak hilang.'
)
assert.ok(
  renderer.some(x => x.endsWith('.js')),
  'Renderer hilang.'
)
for (const name of ['exceljs', 'fflate'])
  assert.ok(files.includes('node_modules/' + name + '/package.json'), name)
for (const f of [
  'assets/icon.png',
  'assets/NOTICE.txt',
  'out/index.html',
  ...renderer,
  ...['src/main', 'src/domain'].flatMap(p =>
    readdirSync(p)
      .filter(f => /\.([mc]?js)$/.test(f))
      .map(f => p + '/' + f)
  )
]) {
  assert.ok(files.includes(f), 'Berkas hilang dari paket. ' + f)
  assert.ok(get(f).equals(readFileSync(f)), 'Isi paket sudah berbeda dari sumber. ' + f)
}
assert.ok(
  !files.some(f => /^(docs|coverage|\.git|tests|\.local|release)(\/|$)|\.(bku|db|sqlite|pem|key)$/i.test(f)),
  'Data pribadi atau pengembangan ditemukan dalam paket.'
)
const html = get('out/index.html').toString()
assert.ok(!/\b(?:src|href)=["']https?:/i.test(html), 'Dependensi jaringan pada HTML.')
for (const [, asset] of html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g))
  assert.ok(files.includes('out/' + asset))
function header(path) {
  const b = Buffer.alloc(4096)
  const fd = openSync(path, 'r')
  try {
    assert.equal(readSync(fd, b, 0, b.length, 0), b.length)
  } finally {
    closeSync(fd)
  }
  return b
}
function windowsMachine(path) {
  const b = header(path)
  assert.equal(b.readUInt16LE(0), 0x5a4d)
  const off = b.readUInt32LE(0x3c)
  assert.equal(b.readUInt32LE(off), 0x4550)
  return b.readUInt16LE(off + 4)
}
if (win) {
  assert.equal(windowsMachine(app), 0x8664, 'Aplikasi harus x64.')
  const installer = join('release', 'BukuUsaha-' + pkg.version + '-Setup-x64.exe')
  windowsMachine(installer)
  assert.ok(statSync(installer).size > 40 * 1024 ** 2, 'Installer tidak lengkap.')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(installer)) hash.update(chunk)
  writeFileSync(installer + '.sha256', hash.digest('hex') + '  ' + basename(installer) + '\n')
  console.log('Installer dan checksum tersedia di release/.')
} else {
  const elf = header(app)
  assert.equal(elf.subarray(0, 4).toString('hex'), '7f454c46')
  assert.equal(elf.readUInt16LE(18), 62, 'Aplikasi harus x64.')
}
console.log(
  'Paket ' + target + ' x64 v' + pkg.version + ' cocok dengan sumber. ' + files.length + ' entri ASAR.'
)
if (process.platform === (win ? 'win32' : 'linux')) {
  const smoke = spawnSync(app, ['scripts/package-smoke.mjs', asar], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    timeout: 60000
  })
  if (smoke.error) throw smoke.error
  assert.equal(smoke.status, 0, 'Uji mesin di dalam paket gagal.')
} else {
  console.log('Jalankan uji mesin paket di sistem operasi tujuan.')
}
