import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export type Page =
  | 'home'
  | 'sales'
  | 'jobs'
  | 'production'
  | 'buy'
  | 'catalog'
  | 'inventory'
  | 'cash'
  | 'bills'
  | 'reports'
  | 'prefs'
export type Mode = 'sale' | 'order' | 'purchase'
export type Action =
  | Mode
  | 'init'
  | 'profile'
  | 'opening'
  | 'lock'
  | 'item'
  | 'importItems'
  | 'account'
  | 'category'
  | 'draft'
  | 'dropDraft'
  | 'countDraft'
  | 'count'
  | 'shipment'
  | 'receipt'
  | 'advance'
  | 'consume'
  | 'stage'
  | 'deliver'
  | 'pay'
  | 'cost'
  | 'vendor'
  | 'vendorStage'
  | 'cancelOrder'
  | 'cancelPurchase'
  | 'saleReturn'
  | 'purchaseReturn'
  | 'income'
  | 'expense'
  | 'capital'
  | 'draw'
  | 'transfer'
  | 'manualBill'
  | 'adjust'
  | 'reverse'
  | 'revision'
  | 'waste'
export type Bag = Record<string, unknown>
export type Range = { from: string; until: string }
export interface Profile {
  name: string
  owner: string
  phone: string
  address: string
  start: string
  opening: string
  lock: string
}
export type ItemKind = 'goods' | 'material' | 'service' | 'print' | 'vendor' | 'supply' | 'ink'
export interface Item {
  id: string
  code: string
  name: string
  category: string
  unit: string
  kind: ItemKind
  method: 'unit' | 'm' | 'm2' | 'manual'
  rate: number
  cost: number
  min: number
  factor: number
  pack: string
  note: string
  active: boolean
  barcode: string
  ink: number | null
  step: number
  minSize: number
  minPrice: number
  parts: { itemId: string; q: number; bySize: boolean }[]
}
export interface Account {
  id: string
  name: string
  active: boolean
  cash: string
  balance: number
  change: number
}
export interface Category {
  id: string
  name: string
  type: 'expense' | 'income'
  account: string
}
export interface Stock {
  id: string
  lastId?: string
  code: string
  name: string
  unit: string
  active: boolean
  qty: number
  value: number
  avg: number
  low: boolean
  min: number
  category: string
}
export interface Draft {
  id: string
  date: string
  type: Mode | 'count'
  payload: Bag
  lines: CountLine[]
  replaces?: string
}
export interface CountLine {
  itemId: string
  lastId?: string
  system: number
  physical: string
  value: string
  reason: string
}
export interface BackupLog {
  id: string
  kind: string
  at: string
  date: string
  ok: boolean
  path: string
  message: string
}
export interface State {
  profile: Profile
  version: string
  items: Item[]
  stocks: Stock[]
  accounts: Account[]
  categories: Category[]
  drafts: Draft[]
  logo: string
  lastBackup: BackupLog | null
  backupError: string
}
export interface Bill {
  id: string
  no: string
  date: string
  due: string
  origin: string
  party: string
  phone: string
  docId: string
  status: string
  type: 'ar' | 'ap' | 'loan' | 'fromVendor' | 'toBuyer'
  amount: number
  adjusted: number
  paid: number
  left: number
  overdue: boolean
  account: string
  purpose: string
  note: string
  days: number
  void: boolean
}
export interface Line {
  name: string
  itemId: string
  code: string
  category: string
  unit: string
  kind: ItemKind
  q: number
  rate: number
  extra: number
  cut: number
  gross: number
  add: number
  net: number
  customRate: boolean
  method: string
  length?: number
  width?: number
  billed: number
  actual: number
  note: string
  materials: { itemId: string; q: number }[]
  cogs: number
  inkEstimate: number | null
  pack: string
  receivedQ: number
  returnedQ: number
  factor: number
  baseQ: number
  expense?: number
  returnCost?: number
  returnValue?: number
  wip?: number
}
export interface Doc {
  id: string
  type: Action
  date: string
  no: string
  stage: string
  note: string
  party: string
  phone: string
  reference: string
  version: number
  due: string
  deadline: string
  lastDate: string
  lastEvent: string
  title: string
  brief: string
  designType: string
  revisionLimit: number
  total: number
  paid: number
  returns: number
  cut: number
  gross: number
  surcharge: number
  expense: number
  change: number
  advance: number
  applied: number
  refundTotal?: number
  refunded?: number
  replacesId?: string
  account?: string
  from?: string
  to?: string
  categoryId?: string
  billType?: string
  counter?: string
  fee?: number
  itemId?: string
  qty?: number
  direction?: string
  lines: Line[]
  wip: number
  cancelCost: number
  category: string
  reason: string
  replaces: string
  deliveryDate: string
  cancelled: number
  received: number
  receivedNet: number
  source: string
  store: string
  tracking: string
  invoice: string
  service: number
  freight: number
  parts: {
    id: string
    index: number
    itemId: string
    name: string
    unit: string
    q: number
    amount: number
    wasteQ: number
  }[]
  costs: {
    id: string
    no: string
    index: number
    party: string
    type: string
    amount: number
    paid: number
    vendorId: string
  }[]
  vendors: {
    id: string
    no: string
    index: number
    party: string
    stage: string
    fee: number
    freight: number
    deadline: string
    note: string
  }[]
  revisions: { date: string; note: string; amount: number; no: string }[]
  differences?: { name: string; system: number; physical: number; delta: number; reason: string }[]
}
export interface Receipt {
  id: string
  no?: string
  docId?: string
  target?: string
  journalNo?: string
  change?: number
}
export interface EventRow {
  id: string
  no: string
  kind: Action
  docId: string
  docNo: string
  date: string
  at: string
  note: string
  reason: string
  reference: string
  journalNo: string
  debit: number
  reversedBy: string
  voids: string
  details: Bag
}
export interface Entry {
  id: string
  eventId: string
  docId: string
  date: string
  account: string
  no: string
  label: string
  memo: string
  debit: number
  credit: number
  journalNo: string
}
export interface Move {
  id: string
  name: string
  itemId: string
  unit: string
  date: string
  no: string
  reason: string
  start: number
  qty: number
  delta: number
  amount: number
  value: number
}
export interface Attachment {
  id: string
  name: string
  scope: string
  size: number
  linked: boolean
  missing: boolean
  thumbnail: string
}
export interface Detail {
  doc: Doc
  events: EventRow[]
  ledger: Entry[]
  moves: Move[]
  bills: Bill[]
  files: Attachment[]
  replacement: string
}
export interface Overview extends Range {
  cash: Account[]
  cashTotal: number
  cashChange: number
  cashStart: number
  revenue: number
  gross: number
  profit: number
  assets: number
  inventory: number
  wip: number
  dp: number
  ar: number
  ap: number
  prepaid: number
  expenses: number
  other: number
  cogs: number
  purchased: number
  waste: number
  low: Stock[]
  lowCount: number
  bills: Bill[]
  overdue: number
  jobs: Doc[]
  leaders: { id: string; name: string; category: string; qty: string; net: number }[]
  design: Doc[]
  stages: { new: number; ready: number; active: number; unpaid: number }
  recent: {
    id: string
    docId: string
    no: string
    kind: Action
    date: string
    label: string
    amount: number
  }[]
  series: { date: string; sales: number; profit: number; cash: number }[]
}
export interface Report extends Range {
  title: string
  columns: string[]
  rows: (string | number | null)[][]
  money: number[]
  numbers: number[]
  links: string[]
}
export interface Preferences {
  automatic: boolean
  onClose: boolean
  compressed: boolean
  jobs: boolean
  keep: number
}
export interface Backup {
  folder: string
  path: string
  prefs: Preferences
  estimate: { count: number; bytes: number; linked: number; missing: number }
  logs: BackupLog[]
}
export interface Restore {
  company: string
  created: string
  files: number
  appVersion: string
  omitted: { name: string; status: string }[]
  token: string
}
export interface Audit {
  id: string
  date: string
  at: string
  action: string
  target: string
  no: string
  reason: string
  before: unknown
  after: unknown
}
export interface Read {
  start: State
  dashboard: Overview
  docs: { list: Doc[]; more: boolean }
  detail: Detail
  bills: Bill[]
  report: Report
  cash: { balances: Account[]; rows: Entry[] }
  check: { ok: boolean; checks: Record<string, number> }
  backup: Backup
  attachments: Attachment[]
  audit: Audit[]
  auditDetail: Bag | null
}
export type Reply<T> = Promise<{ ok: true; data: T } | { ok: false; field: string; message: string }>
export type Imported = { line: number; name: string; code: string; error: string; data: Bag }[]
export interface Bridge {
  read: <T extends keyof Read>(key: T, input?: Bag) => Reply<Read[T]>
  editing: (value: boolean) => Reply<void>
  submit: (command: { id: string; action: Action; data: Bag }) => Reply<Receipt>
  print: (options: Bag) => Reply<{ path?: string; printed?: boolean } | null>
  export: (options: Bag) => Reply<{ path: string } | null>
  previewImport: () => Reply<Imported | null>
  attach: (input: Bag) => Reply<{ id: string } | null>
  openAttachment: (id: string) => Reply<void>
  backup: (options: Bag) => Reply<(BackupLog & { omitted: unknown[] }) | null>
  preferences: (input: Preferences) => Reply<Preferences>
  destination: () => Reply<string | null>
  previewRestore: () => Reply<Restore | null>
  restore: (token: string) => Reply<Restore & { safety: string }>
  cancelRestore: () => Reply<void>
  onBackup: (listener: (data: { ok: boolean; message?: string }) => void) => () => void
}
declare global {
  interface Window {
    buku: Bridge
  }
}
export interface Overlay {
  kind: string
  id?: string
  mode?: Mode
  action?: Action
  data?: Bag
  doc?: Doc
  bill?: Bill
  title?: string
}
export interface AppContext {
  initialQuery?: <K extends keyof Read>(key: K, params: Bag) => Read[K]
  state: State
  page: Page
  tick: number
  busy: boolean
  params: Bag
  heading: string
  go: (page: Page, params?: Bag) => void
  open: (overlay: Overlay) => void
  close: () => void
  back: () => void
  next: (overlay: Overlay) => void
  detail: (id: string) => void
  message: (text: string, kind?: 'error' | 'ok') => void
  refresh: () => Promise<void>
  transact: (
    action: Action,
    input: Bag,
    options?: { stay?: boolean; detail?: boolean; id?: string; message?: string }
  ) => Promise<Receipt>
  run: <T>(job: () => Promise<T>) => Promise<T>
}
export type NavItem = { key: Page; title: string; icon: LucideIcon }
export type Children = { children: ReactNode }
