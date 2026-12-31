import { _electron as electron, expect, test as base } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import type { Read } from '../src/ui/model'

const images = resolve('.local/qa')
mkdirSync(images, { recursive: true })
const snap = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.screenshot({ path: join(images, name + '.png'), animations: 'disabled', caret: 'hide' })
}
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const doc = (page: Page, number: RegExp) => page.getByRole('dialog', { name: number })
async function read<K extends keyof Read>(
  page: Page,
  key: K,
  params: Record<string, unknown> = {}
): Promise<Read[K]> {
  const answer = await page.evaluate(async ({ key, params }) => window.buku.read(key, params), {
    key,
    params
  })
  if (!answer.ok) throw Error(answer.message)
  return answer.data as Read[K]
}

const test = base.extend<{ desktop: { app: ElectronApplication; page: Page; home: string } }>({
  desktop: async ({}, use, info) => {
    const home = mkdtempSync(join(tmpdir(), 'bukuusaha-test-'))
    let app: ElectronApplication | undefined, page: Page | undefined
    const errors: string[] = []
    try {
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(process.env))
        if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v
      env.BUKUUSAHA_TEST_DIR = home
      app = await electron.launch({ args: ['.'], cwd: process.cwd(), env, timeout: 25000 })
      page = await app.firstWindow({ timeout: 15000 })
      page.on('pageerror', error => errors.push(error.message))
      page.on('request', request => {
        if (/^https?:/.test(request.url())) errors.push(request.url())
      })
      await page.setViewportSize({ width: 1366, height: 768 })
      await expect(page.getByRole('heading', { name: 'Selamat datang' })).toBeVisible()
      expect(await app.evaluate(({ app }) => app.getPath('userData'))).toEqual(home)
      await use({ app, page, home })
      expect(errors).toEqual([])
    } finally {
      if (info.status !== info.expectedStatus) {
        if (page && !page.isClosed()) await snap(page, 'error-' + info.title.slice(0, 5)).catch(() => {})
        const log = join(home, 'logs', 'app.log')
        if (existsSync(log)) console.error(readFileSync(log, 'utf8').slice(-4000))
      }
      if (app) {
        if (page && !page.isClosed())
          await page
            .evaluate(async () => {
              await window.buku?.editing(false)
            })
            .catch(() => {})
        await app.close()
      }
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
    }
  }
})

async function start(page: Page) {
  await field(page, 'Nama usaha').fill('Studio Cetak Kita')
  await btn(page, 'Buat pembukuan').click()
  await expect(page.locator('.metric.feature strong')).toHaveText('Rp0')
}
async function add(page: Page, code: string, index = 1) {
  await page.keyboard.press('F3')
  await expect(field(page, 'Cari produk')).toBeFocused()
  await page.keyboard.type(code)
  await page.keyboard.press('Enter')
  await expect(field(page, 'Jumlah ' + index)).toBeFocused()
}
async function closeDoc(page: Page) {
  const close = page.getByRole('dialog').getByRole('button', { name: 'Tutup', exact: true })
  await expect(close).toBeEnabled()
  await close.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('TC-01, TC-02, TC-31, TC-34 · kasir dengan keyboard, cetak PDF, saldo dan pemuatan ulang', async ({
  desktop: { app, page, home }
}) => {
  await snap(page, '01-pembukaan')
  expect(
    await page.evaluate(() => ({
      node: typeof window.require,
      bridge: typeof window.buku,
      secure: window.isSecureContext
    }))
  ).toEqual({ node: 'undefined', bridge: 'object', secure: true })
  await start(page)
  await btn(page, 'Isi saldo awal').click()
  await field(page, 'Kas tunai').fill('1000000')
  await btn(page, 'Tambah stok').click()
  await field(page, 'Item').selectOption({ label: 'HVS A4 · lembar' })
  await field(page, 'Jumlah').fill('500')
  await field(page, 'Nilai total').fill('75000')
  await btn(page, 'Periksa saldo').click()
  await expect(page.getByRole('dialog')).toContainText('Rp1.075.000')
  await btn(page, 'Konfirmasi saldo awal').click()
  await expect(page.locator('.metric.feature strong')).toHaveText('Rp1.000.000')
  await page.keyboard.press('F2')
  await expect(field(page, 'Cari produk')).toBeFocused()
  await expect(page.locator('.search.picker')).toHaveCSS('border-color', 'rgb(16, 136, 114)')
  await add(page, 'PR-02')
  await page.keyboard.press('0')
  await page.keyboard.press('F8')
  await expect(field(page, 'Jumlah 1')).toHaveAttribute('aria-invalid', 'true')
  await expect(field(page, 'Harga 1')).toHaveValue('2000')
  await expect(field(page, 'Jumlah 1')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('10')
  await expect(page.locator('.final-total strong')).toHaveText('Rp20.000')
  await expect(page.getByRole('dialog').getByText(/pilih pelanggan|nama pihak|nomor telepon/i)).toHaveCount(0)
  await snap(page, '02-penjualan')
  await page.keyboard.press('F8')
  await expect(doc(page, /^INV-/)).toContainText('Rp1.500')
  const state = await read(page, 'start')
  expect(state.stocks.find(s => s.code === 'BHN-01')?.qty).toBe(4900000)
  expect((await read(page, 'bills')).length).toBe(0)
  await snap(page, '03-faktur')
  const paper = field(page, 'Ukuran kertas invoice')
  await expect(paper).toHaveValue('80mm')
  for (const width of [80, 58]) {
    await paper.selectOption(width + 'mm')
    const path = join(home, 'contoh-' + width + '.pdf')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, path)
    await btn(page, 'PDF').click()
    await expect.poll(() => existsSync(path)).toBe(true)
    const pdf = readFileSync(path).toString('latin1')
    expect(pdf.startsWith('%PDF')).toBe(true)
    const pages = [...pdf.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)]
    expect(pages).toHaveLength(1)
    expect(Math.abs((Number(pages[0][1]) * 25.4) / 72 - width)).toBeLessThan(0.5)
    expect((Number(pages[0][2]) * 25.4) / 72).toBeLessThan(150)
  }
  await closeDoc(page)
  await page.reload()
  expect(await page.evaluate(() => localStorage.getItem('invoicePaper'))).toBe('58mm')
  await expect(page.locator('.metric.feature strong')).toHaveText('Rp1.020.000')
  await expect(page.locator('.metrics')).toContainText('Rp18.500')
  expect((await read(page, 'docs', { type: 'sale' })).list).toHaveLength(1)
  expect((await read(page, 'check')).ok).toBe(true)
  await snap(page, '04-dashboard')
})

test('TC-33 · 20 baris pada 1366 × 768 dan navigasi ringkas', async ({ desktop: { page } }) => {
  await start(page)
  await btn(page, 'Ringkas navigasi').click()
  await expect(page.locator('.layout')).toHaveClass(/compact/)
  await page.keyboard.press('F2')
  for (let i = 1; i <= 20; i++) await add(page, 'DS-01', i)
  await expect(page.locator('.edit-line')).toHaveCount(20)
  await expect(page.locator('.final-total strong')).toHaveText('Rp1.000.000')
  await expect(page.locator('.final-total')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: /Konfirmasi penjualan/ })).toBeInViewport({ ratio: 1 })
  expect(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('.main,.editor,.editor-body,.edit-scroll,.checkout')
      ]
        .filter(e => e.scrollWidth > e.clientWidth + 1)
        .map(e => e.className)
    )
  ).toEqual([])
  await snap(page, '05-dua-puluh-baris')
  await page.keyboard.press('F8')
  await expect(doc(page, /^INV-/)).toBeVisible()
  expect((await read(page, 'docs', { type: 'sale' })).list[0].lines.length).toBe(20)
})

test('TC-03, TC-04 · piutang hanya saat ada sisa, pelunasan tidak menambah omzet', async ({
  desktop: { page }
}) => {
  await start(page)
  await page.keyboard.press('F2')
  await add(page, 'DS-01')
  await field(page, 'Jumlah 1').fill('4')
  await expect(field(page, 'Nama pihak yang berutang')).toHaveCount(0)
  await btn(page, 'Nominal').click()
  await field(page, 'Dibayar').fill('50000')
  await field(page, 'Nama pihak yang berutang').fill('Rani')
  await expect(page.locator('.final-due b')).toHaveText('Rp150.000')
  await page.keyboard.press('F8')
  await expect(doc(page, /^INV-/)).toContainText('Rp150.000')
  await btn(page, 'Terima').click()
  await expect(field(page, 'Pembayaran pokok')).toHaveValue('150000')
  await btn(page, 'Simpan pembayaran').click()
  await expect(doc(page, /^INV-/)).toContainText('Lunas')
  await closeDoc(page)
  await expect(page.locator('.metric.feature strong')).toHaveText('Rp200.000')
  await expect(page.locator('.metric').filter({ hasText: 'Omzet bersih' }).locator('strong')).toHaveText(
    'Rp200.000'
  )
  expect((await read(page, 'bills'))[0].left).toBe(0)
  expect((await read(page, 'check')).ok).toBe(true)
})

test('TC-14, TC-15, TC-35 · aset lokal, DP, status produksi dan penyerahan', async ({
  desktop: { page }
}) => {
  await start(page)
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return Array.from(document.fonts)
      .filter(f => f.status === 'loaded')
      .map(f => f.family)
  })
  expect(fonts.join()).toContain('Plus Jakarta Sans')
  expect(
    await page
      .locator('img')
      .evaluateAll(images => images.every(i => (i as HTMLImageElement).naturalWidth > 0))
  ).toBe(true)
  await page.locator('.rail').getByRole('button', { name: 'Pesanan', exact: true }).click()
  await page.locator('.page-head').getByRole('button', { name: 'Pesanan baru', exact: true }).click()
  await add(page, 'BN-01')
  await field(page, 'Jumlah 1').fill('2')
  await field(page, 'Panjang (cm)').fill('300')
  await field(page, 'Lebar (cm)').fill('200')
  await expect(page.locator('.final-total strong')).toHaveText('Rp300.000')
  await add(page, 'DS-01', 2)
  await field(page, 'Nama pemesan').fill('Aris')
  await field(page, 'Nama pekerjaan').fill('Banner kedai kopi')
  await btn(page, 'Sebagian').click()
  await field(page, 'Nominal DP').fill('150000')
  await page.keyboard.press('F8')
  const order = doc(page, /^ORD-/)
  await expect(order.locator('.doc-summary')).toContainText('DP')
  await field(page, 'Ukuran kertas invoice').selectOption('58mm')
  await btn(page, 'Ubah tahap').click()
  await page.getByRole('combobox', { name: 'Tahap pekerjaan', exact: true }).selectOption('ready')
  await btn(page, 'Konfirmasi').click()
  await expect(order.locator('.doc-summary')).toContainText('Siap diambil')
  await expect(order.locator('.doc-summary')).toContainText('DP')
  await expect(field(page, 'Ukuran kertas invoice')).toHaveValue('58mm')
  await snap(page, '06-pesanan')
  await btn(page, 'Serahkan').click()
  await field(page, 'Pembayaran tambahan').fill('0')
  await btn(page, 'Konfirmasi').click()
  await expect(order.locator('.doc-summary')).toContainText('Diserahkan')
  expect((await read(page, 'bills'))[0].left).toBe(200000)
  expect((await read(page, 'check')).ok).toBe(true)
  await closeDoc(page)
  for (const label of [
    'Produksi',
    'Pembelian',
    'Produk & jasa',
    'Persediaan',
    'Kas & bank',
    'Utang & piutang',
    'Laporan',
    'Pengaturan',
    'Dashboard'
  ]) {
    await page.locator('.rail').getByRole('button', { name: label, exact: true }).click()
    await expect(page.locator('main h1')).toBeVisible()
    await expect(page.locator('main .loading')).toHaveCount(0)
    await expect(page.locator('main [role=alert]')).toHaveCount(0)
    if (['Laporan', 'Produk & jasa', 'Dashboard'].includes(label))
      await snap(page, '07-' + label.split(' ')[0])
  }
})

test('Batalkan penutupan jendela, simpan draf, lanjutkan dan konfirmasi satu kali', async ({
  desktop: { app, page }
}) => {
  await start(page)
  await page.keyboard.press('F2')
  await add(page, 'DS-01')
  await field(page, 'Jumlah 1').fill('3')
  await expect(page.locator('.final-total strong')).toHaveText('Rp150.000')
  const message = await app.evaluate(async ({ BrowserWindow, dialog }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const original = dialog.showMessageBox
    return new Promise<string>(resolve => {
      dialog.showMessageBox = (async (...args: unknown[]) => {
        dialog.showMessageBox = original
        resolve((args.at(-1) as { message: string }).message)
        return { response: 0, checkboxChecked: false }
      }) as typeof dialog.showMessageBox
      win.close()
    })
  })
  expect(message).toBe('Transaksi belum disimpan.')
  await expect(field(page, 'Jumlah 1')).toHaveValue('3')
  await btn(page, 'Simpan draf').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await read(page, 'docs', { type: 'sale' })).list).toHaveLength(0)
  await btn(page, 'Penjualan').click()
  await btn(page, 'Lanjutkan').click()
  await expect(field(page, 'Jumlah 1')).toHaveValue('3')
  await page.keyboard.press('F8')
  await expect(doc(page, /^INV-/)).toBeVisible()
  expect((await read(page, 'docs', { type: 'sale' })).list).toHaveLength(1)
  expect((await read(page, 'start')).drafts).toHaveLength(0)
})
