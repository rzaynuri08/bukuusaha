import { app, BrowserWindow, Menu, ipcMain, protocol, session, dialog, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve, extname, basename, isAbsolute } from 'node:path'
import { mkdirSync, readFileSync, appendFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { Service, writeAtomic } from './service.mjs'
import { check, choice } from '../domain/numbers.mjs'
import { attachmentViews, resolveFile, saveFile, extensionsFor, verifyFile } from './attachments.mjs'
import { invoiceHtml, reportHtml, csv } from './output.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const base = resolve(here, '../..')
const origin = 'buku://app/'
const homeOverride = !app.isPackaged && process.env.BUKUUSAHA_TEST_DIR
app.setName('BukuUsaha')
if (homeOverride && isAbsolute(homeOverride)) {
  mkdirSync(homeOverride, { recursive: true })
  app.setPath('userData', homeOverride)
}
app.setAppUserModelId('id.bukuusaha.desktop')
protocol.registerSchemesAsPrivileged([
  { scheme: 'buku', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

let main,
  service,
  timer,
  busy = false,
  finishing = false,
  readyToClose = false,
  editing = false
const logDir = join(app.getPath('userData'), 'logs')
function log(error) {
  try {
    mkdirSync(logDir, { recursive: true })
    appendFileSync(
      join(logDir, 'app.log'),
      new Date().toISOString() + ' ' + String(error.stack || error) + '\n',
      { mode: 0o600 }
    )
  } catch {}
}
function publicError(error) {
  if (error.userError) return error.message
  if (error.code === 'ENOSPC') return 'Ruang penyimpanan tidak mencukupi. Pilih drive lain.'
  if (['EACCES', 'EPERM', 'EBUSY'].includes(error.code))
    return 'Berkas sedang dipakai atau izin ditolak. Periksa folder dan coba lagi.'
  if (error.code === 'ENOENT') return 'Folder atau berkas tidak ditemukan. Periksa drive dan tautan.'
  if (error.code === 'ERR_SQLITE_ERROR')
    return 'Perubahan tidak tersimpan. Periksa data dan ruang penyimpanan.'
  if (error.code === 'Z_DATA_ERROR' || error.code === 'Z_BUF_ERROR') return 'Arsip rusak atau tidak lengkap.'
  return 'Proses gagal. Periksa isian atau berkas, lalu coba lagi.'
}
function endpoint(key, fn, write = true) {
  ipcMain.handle('buku:' + key, async (event, ...args) => {
    let entered = false
    try {
      const frame = event.senderFrame
      check(
        main &&
          !main.isDestroyed() &&
          event.sender === main.webContents &&
          frame === main.webContents.mainFrame &&
          frame.url === origin + 'index.html',
        'Permintaan ditolak.'
      )
      check(JSON.stringify(args).length <= 12 * 1024 ** 2, 'Permintaan terlalu besar.')
      check(!finishing, 'Aplikasi sedang ditutup.')
      if (write) {
        check(!busy, 'Proses sebelumnya masih berlangsung. Tunggu sebentar.')
        entered = busy = true
      }
      return { ok: true, data: await fn(...args) }
    } catch (error) {
      if (!error.userError) log(error)
      return { ok: false, message: publicError(error), field: error.field || '' }
    } finally {
      if (entered) busy = false
    }
  })
}
async function choose(title, extensions) {
  const r = await dialog.showOpenDialog(main, {
    title,
    properties: ['openFile'],
    filters: [{ name: title, extensions }]
  })
  return r.canceled ? null : r.filePaths[0]
}
async function pickFolder(title) {
  const r = await dialog.showOpenDialog(main, { title, properties: ['openDirectory', 'createDirectory'] })
  return r.canceled ? null : r.filePaths[0]
}
async function savePath(name, format) {
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
  const result = await dialog.showSaveDialog(main, {
    title: 'Simpan ' + format.toUpperCase(),
    defaultPath: join(app.getPath('documents'), clean + '.' + format),
    filters: [{ name: format.toUpperCase(), extensions: [format] }]
  })
  if (result.canceled) return null
  const path = result.filePath
  check(extname(path).toLowerCase() === '.' + format, 'Nama berkas harus diakhiri dengan .' + format)
  check(
    !resolve(path).toLowerCase().startsWith(resolve(service.work.live).toLowerCase()),
    'Pilih folder di luar data aktif.'
  )
  return path
}

async function output(input) {
  const { db } = service
  const logo = attachmentViews(db, service.work.live, 'profile')[0]?.thumbnail
  const sheet = input.report ? service.read('report', input.report) : null
  const paper = choice(input.paper ?? 'A4', ['A4', '58mm', '80mm'], 'Ukuran kertas')
  const width = sheet || paper === 'A4' ? 0 : parseInt(paper, 10)
  const html = sheet
    ? reportHtml(service.profile, sheet, logo)
    : invoiceHtml(db, input.docId, logo, input.billId, width)
  const name = sheet ? sheet.title + ' ' + sheet.until : db.get('docs', input.docId).no
  const pdf = input.pdf === true
  const path = pdf ? await savePath(name, 'pdf') : null
  if (pdf && !path) return null
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      javascript: false,
      partition: 'print'
    }
  })
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', e => e.preventDefault())
    const route = 'buku://print/document.html'
    const printProtocol = win.webContents.session.protocol
    printProtocol.handle('buku', request =>
      request.url === route
        ? new Response(html, { headers: { 'content-type': 'text/html;charset=utf-8' } })
        : new Response(null, { status: 403 })
    )
    try {
      await win.loadURL(route)
      // The receipt has a fixed CSS width. Measure after the logo and fonts load.
      // Electron takes inches for PDF, but microns for the native print dialog.
      let pageSize = 'A4'
      if (width) {
        const pixels = await win.webContents.executeJavaScriptInIsolatedWorld(1, [
          { code: 'document.fonts.ready.then(() => document.body.getBoundingClientRect().height)' }
        ])
        check(Number.isFinite(pixels) && pixels > 0, 'Ukuran invoice tidak dapat dihitung.')
        const height = Math.min(2000, Math.ceil((pixels * 25.4) / 96) + 2)
        pageSize = pdf
          ? { width: width / 25.4, height: height / 25.4 }
          : { width: width * 1000, height: height * 1000 }
      }
      if (pdf) {
        const bytes = await win.webContents.printToPDF({
          printBackground: true,
          preferCSSPageSize: !width,
          pageSize,
          ...(width && { margins: { top: 0, right: 0, bottom: 0, left: 0 } })
        })
        writeAtomic(path, bytes)
        return { path }
      }
      return await new Promise((resolve, reject) => {
        win.webContents.print(
          {
            silent: false,
            printBackground: true,
            pageSize,
            ...(width && { margins: { marginType: 'none' } }),
            landscape: !!sheet && sheet.columns.length > 6
          },
          (ok, reason) =>
            ok
              ? resolve({ printed: true })
              : /cancel/i.test(reason)
                ? resolve(null)
                : reject(new Error(reason))
        )
      })
    } finally {
      printProtocol.unhandle('buku')
    }
  } finally {
    win.destroy()
  }
}

function connect() {
  endpoint('read', (key, filters) => service.read(key, filters), false)
  endpoint(
    'editing',
    value => {
      check(typeof value === 'boolean', 'Penanda perubahan tidak valid.')
      editing = value
    },
    false
  )
  endpoint('submit', command => service.execute(command))
  endpoint('print', output)
  endpoint('export', async input => {
    const ext = choice(input.format, ['csv', 'xlsx'])
    const book = await import('./spreadsheet.mjs')
    let data
    if (input.catalog) {
      const catalog = service.db.list('items')
      let items = catalog
      if (Array.isArray(input.ids)) {
        const ids = new Set(input.ids)
        items = items.filter(i => ids.has(i.id))
      }
      data = book.catalogTable(items, catalog)
    } else data = service.read('report', input.report)
    const path = await savePath(data.title + (data.until ? ' ' + data.until : ''), ext)
    if (!path) return null
    writeAtomic(path, ext === 'csv' ? csv(data) : await book.workbookBuffer(data))
    return { path }
  })
  endpoint('previewImport', async () => {
    const path = await choose('Impor katalog Excel', ['xlsx'])
    if (!path) return null
    return (await import('./spreadsheet.mjs')).previewWorkbook(service.db, path)
  })
  endpoint('attach', async input => {
    const file = await choose('Pilih lampiran', extensionsFor(input.scope))
    if (!file) return null
    return saveFile(service.db, service.work.live, file, input)
  })
  endpoint('openAttachment', async id => {
    const item = service.db.get('attachments', id)
    check(item, 'Lampiran tidak ada.')
    const file = resolveFile(service.work.live, item)
    check(file, 'Lokasi file berubah. Tautkan ulang berkas.')
    verifyFile(file, item)
    const result = await dialog.showMessageBox(main, {
      type: 'question',
      message: 'Buka ' + item.name + ' di aplikasi terkait?',
      detail: 'Buka hanya berkas yang Anda percayai.',
      buttons: ['Batal', 'Buka berkas'],
      defaultId: 0,
      cancelId: 0
    })
    if (result.response === 1) {
      const error = await shell.openPath(file)
      check(!error, 'Tidak ada aplikasi yang dapat membuka berkas ini.')
    }
  })
  endpoint('preferences', input => service.setPreferences(input))
  endpoint('destination', async () => {
    const folder = await pickFolder('Lokasi cadangan otomatis')
    return folder ? service.setDestination(folder) : null
  })
  endpoint('backup', async (input = {}) => {
    const folder = input.choose ? await pickFolder('Simpan cadangan di folder') : service.folder
    return folder ? service.backup('manual', folder, input.jobs) : null
  })
  endpoint('previewRestore', async () => {
    const path = await choose('Pulihkan cadangan BukuUsaha', ['bku'])
    if (!path) return null
    return service.work.preview(path)
  })
  endpoint('cancelRestore', () => service.work.cancel())
  endpoint('restore', token => service.work.restore(token))
}

function registerAssets() {
  const type = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.png': 'image/png'
  }
  protocol.handle('buku', async request => {
    const url = new URL(request.url)
    if (
      url.host !== 'app' ||
      !/^\/(?:index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(url.pathname) ||
      !Object.hasOwn(type, extname(url.pathname))
    )
      return new Response(null, { status: 403 })
    try {
      const file = await readFile(join(base, 'out', url.pathname))
      return new Response(file, {
        headers: {
          'content-type': type[extname(url.pathname)],
          'content-security-policy':
            "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          'x-content-type-options': 'nosniff'
        }
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_w, _permission, cb) => cb(false))
  session.defaultSession.on('will-download', event => event.preventDefault())
}

async function autoBackup() {
  if (busy || finishing || !main || main.isDestroyed()) return
  busy = true
  try {
    const result = await service.automatic()
    if (result) main.webContents.send('buku:backup-status', { ok: true })
  } catch (error) {
    log(error)
    if (!main.isDestroyed())
      main.webContents.send('buku:backup-status', { ok: false, message: publicError(error) })
  } finally {
    busy = false
  }
}

async function start() {
  const home = app.getPath('userData')
  service = new Service(home, app.getVersion())
  Menu.setApplicationMenu(null)
  registerAssets()
  connect()
  main = new BrowserWindow({
    title: 'BukuUsaha',
    width: 1366,
    height: 850,
    minWidth: 1000,
    minHeight: 650,
    icon: join(base, 'assets/icon.png'),
    show: false,
    backgroundColor: '#f6f8fa',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged
    }
  })
  main.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  main.webContents.on('will-navigate', e => e.preventDefault())
  main.webContents.on('will-attach-webview', e => e.preventDefault())
  main.webContents.on('did-start-navigation', (_event, _url, samePage, isMainFrame) => {
    if (isMainFrame && !samePage) editing = false
  })
  main.once('ready-to-show', () => main.show())
  main.on('close', async e => {
    if (readyToClose) return
    e.preventDefault()
    if (finishing) return
    if (busy) {
      dialog.showMessageBox(main, {
        type: 'info',
        message: 'Tunggu proses aktif selesai sebelum menutup BukuUsaha.'
      })
      return
    }
    finishing = true
    try {
      if (editing) {
        const { response } = await dialog.showMessageBox(main, {
          type: 'question',
          message: 'Transaksi belum disimpan.',
          detail: 'Kembali untuk menyimpan draf atau tutup BukuUsaha dan buang perubahan ini.',
          buttons: ['Kembali ke transaksi', 'Buang perubahan dan tutup'],
          defaultId: 0,
          cancelId: 0
        })
        if (response !== 1) {
          finishing = false
          return
        }
      }
      // A new book can close before the first scheduled backup.
      await service.automatic(service.preferences.onClose)
    } catch (error) {
      log(error)
      const result = await dialog.showMessageBox(main, {
        type: 'warning',
        message: 'Cadangan saat keluar gagal.',
        detail: publicError(error),
        buttons: ['Kembali', 'Tutup tanpa cadangan baru'],
        defaultId: 0,
        cancelId: 0
      })
      if (!result.response) {
        finishing = false
        return
      }
    }
    clearInterval(timer)
    service.work.close()
    readyToClose = true
    main.destroy()
  })
  await main.loadURL(origin + 'index.html')
  timer = setInterval(() => void autoBackup(), 15 * 60 * 1000)
  if (service.profile) void autoBackup()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (main && !main.isDestroyed()) {
      if (main.isMinimized()) main.restore()
      main.show()
      main.focus()
    }
  })
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(start)
    .catch(error => {
      log(error)
      dialog.showErrorBox(
        'BukuUsaha belum dapat dibuka',
        publicError(error) + '\nPeriksa log di ' + logDir + '.'
      )
      app.quit()
    })
}
