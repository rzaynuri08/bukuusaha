import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runInNewContext } from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import { account, date } from './fixture.mjs'

// Keep the Electron boundary in this test. Only the native window, IPC
// transport, and file dialogs are simulated. The preload, handlers, database,
// archive, and export routines are those used by the desktop application.
test(
  'IPC desktop · asal jendela, transaksi, cetak, pencadangan, pemulihan dan penutupan',
  { timeout: 30000 },
  async t => {
    const home = mkdtempSync(join(tmpdir(), 'bukuusaha-ipc-'))
    const handlers = new Map(),
      protocols = new Map()
    let win, bridge, source, destination, bootError, printHtml, printOptions
    const messages = []
    const session = new EventEmitter()
    session.setPermissionCheckHandler = fn => {
      session.check = fn
    }
    session.setPermissionRequestHandler = fn => {
      session.permission = fn
    }
    const protocol = {
      registerSchemesAsPrivileged(s) {
        this.schemes = s
      },
      handle(name, fn) {
        protocols.set(name, fn)
      },
      unhandle(name) {
        protocols.delete(name)
      }
    }
    const dialog = {
      showOpenDialog: async () => ({ canceled: !source, filePaths: source ? [source] : [] }),
      showSaveDialog: async () => ({ canceled: !destination, filePath: destination }),
      showMessageBox: async (_win, options) => {
        messages.push(options.message)
        return { response: 0 }
      },
      showErrorBox: (_label, message) => {
        bootError = message
      }
    }
    class BrowserWindow extends EventEmitter {
      constructor(options) {
        super()
        this.options = options
        this.webContents = Object.assign(new EventEmitter(), {
          mainFrame: { url: '' },
          setWindowOpenHandler(fn) {
            this.onOpen = fn
          },
          session: {
            protocol: {
              ...protocol,
              handle: (_key, fn) => {
                this.print = fn
              },
              unhandle: () => {}
            }
          },
          executeJavaScriptInIsolatedWorld: async () => 384,
          printToPDF: async options => {
            printOptions = options
            return Buffer.from('%PDF-test')
          },
          print: (options, callback) => {
            printOptions = options
            callback(true)
          }
        })
        if (options.webPreferences.preload) win = this
      }
      isDestroyed() {
        return !!this.closed
      }
      destroy() {
        this.closed = true
      }
      async loadURL(url) {
        this.webContents.mainFrame.url = url
        if (this.print) printHtml = await (await this.print({ url })).text()
      }
      async close() {
        await this.listeners('close')[0]({ preventDefault() {} })
      }
    }
    const app = Object.assign(new EventEmitter(), {
      isPackaged: true,
      requestSingleInstanceLock: () => true,
      whenReady: async () => {},
      getPath: () => home,
      setName() {},
      setAppUserModelId() {},
      getVersion: () => '0.1.0',
      quit() {}
    })
    const mock = {
      app,
      BrowserWindow,
      Menu: { setApplicationMenu() {} },
      protocol,
      session: { defaultSession: session },
      dialog,
      shell: {},
      ipcMain: { handle: (name, fn) => handlers.set(name, fn) }
    }
    const handle = registerHooks({
      resolve(specifier, context, next) {
        if (specifier !== 'electron') return next(specifier, context)
        const src =
          'export const {app,BrowserWindow,Menu,ipcMain,protocol,session,dialog,shell}=globalThis[Symbol.for("buku.test.electron")]'
        return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true }
      }
    })
    globalThis[Symbol.for('buku.test.electron')] = mock
    t.after(async () => {
      if (win && !win.isDestroyed()) {
        await bridge?.editing(false)
        await win.close()
      }
      rmSync(home, { recursive: true, force: true })
    })
    try {
      await import('../src/main/index.mjs?test')
      await setImmediate()
    } finally {
      handle.deregister()
      delete globalThis[Symbol.for('buku.test.electron')]
    }
    assert.equal(bootError, undefined)
    const origin = 'buku://app/index.html'
    const sender = win.webContents
    const context = { sender, senderFrame: sender.mainFrame }
    const ipcRenderer = Object.assign(new EventEmitter(), {
      invoke: (name, ...args) => handlers.get(name)(context, ...structuredClone(args))
    })
    const contextBridge = {
      exposeInMainWorld: (name, api) => {
        assert.equal(name, 'buku')
        bridge = api
      }
    }
    const prefs = win.options.webPreferences
    runInNewContext(readFileSync(prefs.preload, 'utf8'), {
      require(name) {
        assert.equal(name, 'electron')
        return { contextBridge, ipcRenderer }
      }
    })
    assert.equal(prefs.nodeIntegration, false)
    assert.ok(prefs.contextIsolation && prefs.sandbox && prefs.webSecurity && !prefs.devTools)
    assert.equal(sender.mainFrame.url, origin)
    assert.equal(sender.onOpen().action, 'deny')
    assert.equal(session.check(), false)
    assert.equal(protocol.schemes[0].privileges.secure, true)
    assert.equal(bridge.invoke, undefined)
    assert.equal(bridge.ipcRenderer, undefined)
    const serve = protocols.get('buku')
    assert.equal((await serve({ url: 'buku://app/src/main/index.mjs' })).status, 403)
    assert.equal((await serve({ url: 'buku://lain/index.html' })).status, 403)
    if (existsSync('out/index.html')) {
      const page = await serve({ url: origin })
      assert.equal(page.status, 200)
      assert.match(page.headers.get('content-security-policy'), /connect-src 'none'/)
      const html = await page.text()
      for (const [, path] of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) {
        assert.equal((await serve({ url: new URL(path, origin).href })).status, 200, path)
      }
    }
    const submit = (action, data) => bridge.submit({ action, id: randomUUID(), data })
    assert.equal((await bridge.read('start')).data.profile, null)
    assert.equal(
      (await handlers.get('buku:submit')({ sender, senderFrame: { url: origin } }, { action: 'init' }))
        .message,
      'Permintaan ditolak.'
    )
    const other = { ...sender }
    assert.equal(
      (await handlers.get('buku:read')({ sender: other, senderFrame: sender.mainFrame }, 'start')).ok,
      false
    )
    await submit('init', { name: 'Uji IPC', start: date, starter: true })
    assert.equal((await bridge.read('unknown')).ok, false)
    const item = (await bridge.read('start')).data.items.find(i => i.code === 'DS-01')
    const sale = { date, account, paid: 50000, lines: [{ itemId: item.id, qty: 1 }] }
    const first = await submit('sale', sale)
    assert.equal(first.ok, true)
    const { docId } = first.data
    assert.equal((await bridge.print({ docId, pdf: true })).data, null)
    destination = join(home, 'nota.pdf')
    await bridge.print({ docId, pdf: true })
    assert.match(printHtml, /Uji IPC/)
    assert.match(printHtml, /Jasa desain/)
    assert.equal(readFileSync(destination, 'utf8'), '%PDF-test')
    assert.equal(printOptions.pageSize, 'A4')
    assert.equal((await bridge.print({ docId, paper: '58mm', pdf: true })).ok, true)
    assert.equal(printOptions.pageSize.width, 58 / 25.4)
    assert.equal(printOptions.pageSize.height, 104 / 25.4)
    assert.match(printHtml, /width:58mm/)
    assert.equal((await bridge.print({ docId, paper: '80mm' })).ok, true)
    assert.deepEqual(printOptions.pageSize, { width: 80000, height: 104000 })
    assert.equal(printOptions.margins.marginType, 'none')
    assert.match(printHtml, /width:80mm/)
    assert.equal((await bridge.print({ docId, paper: '500mm' })).ok, false)
    destination = join(home, 'laporan.csv')
    const report = { type: 'sales', from: date, until: date }
    assert.equal((await bridge.export({ report, format: 'csv' })).ok, true)
    assert.match(readFileSync(destination, 'utf8'), /Jasa desain/)
    const backup = await bridge.backup({ choose: false })
    assert.ok(backup.ok && existsSync(backup.data.path))
    await submit('sale', sale)
    assert.equal((await bridge.read('docs', { type: 'sale' })).data.list.length, 2)
    source = backup.data.path
    const preview = await bridge.previewRestore()
    assert.equal(preview.data.company, 'Uji IPC')
    const result = await bridge.restore(preview.data.token)
    assert.ok(result.ok && existsSync(result.data.safety))
    assert.equal((await bridge.read('docs', { type: 'sale' })).data.list.length, 1)
    assert.equal((await bridge.read('check')).data.ok, true)
    assert.equal((await bridge.editing('true')).ok, false)
    await bridge.editing(true)
    await win.close()
    assert.equal(win.isDestroyed(), false)
    assert.equal(messages.at(-1), 'Transaksi belum disimpan.')
    await bridge.editing(false)
    await win.close()
    assert.equal(win.isDestroyed(), true)
  }
)
