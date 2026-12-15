import type { DisposalDetail, InventoryCheckDetail } from '../types/inventory'
import type { Batch, PurchaseOrderDetail, StockMovement, StockTransfer, StockTransferLine } from '../types/stock'
import type { Supplier } from '../types/suppliers'
import type {
  BrandItem,
  CategoryItem,
  CustomerItem,
  LoyaltyConfigData,
  ProductItem,
} from '../types/api'
import type { CashierShift, OrderRecord, ReturnOrderRecord } from '../types/pos'
import type { PromotionRecord } from '../types/promotions'
import type { AuditLogRecord } from '../types/reports'
import { seedAuditLogs } from './seed/audit-logs'
import { SEED_BRANDS, SEED_CATEGORIES, SEED_PRODUCTS } from './seed/catalog'
import { SEED_CUSTOMERS } from './seed/customers'
import { SEED_LOYALTY_CONFIG } from './seed/loyalty'
import { seedPromotions } from './seed/promotions'
import { seedSales } from './seed/sales'
import { SEED_SYSTEM_SETTINGS, seedStock } from './seed/stock'
import { seedSuppliers } from './seed/suppliers'
import { addDays, toDateOnly } from './time'
import { seedPermissions, seedRoles, type MockPermission, type MockRole } from './seed/rbac'
import { DEFAULT_ROLE_PERMISSIONS } from '../domain/permissions'
import { SEED_PASSWORD, SEED_USERS, type MockUser } from './seed/users'

/** Phiên đăng nhập trong mock (tương ứng REFRESH_TOKENS). */
export interface MockSession {
  accessToken: string
  refreshToken: string
  userId: number
  createdAt: string
}

/** Bảng RETURN_POLICIES (chỉ còn thời hạn đổi trả). */
export interface ReturnPolicy {
  id: number
  policyName: string
  maxReturnDays: number
  isDefault: boolean
  status: 'ACTIVE' | 'INACTIVE'
}

export interface MockTables {
  users: MockUser[]
  /** userId → mật khẩu (mock lưu thô). */
  passwords: Record<string, string>
  sessions: MockSession[]
  permissions: MockPermission[]
  roles: MockRole[]
  auditLogs: AuditLogRecord[]
  shifts: CashierShift[]
  customers: CustomerItem[]
  categories: CategoryItem[]
  brands: BrandItem[]
  products: ProductItem[]
  loyaltyConfig: LoyaltyConfigData
  promotions: PromotionRecord[]
  orders: OrderRecord[]
  returns: ReturnOrderRecord[]
  returnPolicies: ReturnPolicy[]
  suppliers: Supplier[]
  /** Phiếu nhập kho kèm dòng chi tiết (PURCHASE_ORDERS + PURCHASE_ORDER_DETAILS). */
  purchaseOrders: PurchaseOrderDetail[]
  batches: Batch[]
  stockTransfers: StockTransfer[]
  inventoryChecks: InventoryCheckDetail[]
  disposals: DisposalDetail[]
  /** Thẻ kho (STOCK_MOVEMENTS): mọi thay đổi tồn đều có một dòng ở đây (luật 28). */
  stockMovements: StockMovement[]
  /** SYSTEM_SETTINGS dạng khóa → giá trị chuỗi. */
  systemSettings: Record<string, string>
  /** Idempotency-Key đã xử lý → id chứng từ (luật 30). */
  idempotencyKeys: Record<string, number>
  /** Bộ đếm sinh id/mã tất định. */
  counters: Record<string, number>
}

export type TableName = keyof MockTables

/**
 * Phiên bản cấu trúc seed. Đổi cấu trúc bảng hoặc dữ liệu seed thì tăng số này
 * để trình duyệt bỏ dữ liệu cũ. Quyền mới được đồng bộ riêng trong ensureSeeded
 * để không xóa các chỉnh sửa vai trò hiện có.
 */
export const MOCK_DB_VERSION = 10
const KEY_PREFIX = 'se100_mock_'
const keyOf = (table: string) => `${KEY_PREFIX}${table}_v${MOCK_DB_VERSION}`
const META_KEY = keyOf('meta')

/** Seed tất định; ngày tính tương đối so với `today`. */
export function buildSeed(now: Date = new Date()): MockTables {
  // Làm tròn xuống 10 phút để hai lần dựng seed cách nhau vài giây cho dữ liệu y hệt (B2).
  const today = new Date(now)
  today.setMinutes(Math.floor(today.getMinutes() / 10) * 10, 0, 0)
  const permissions = seedPermissions()
  const clone = <T>(value: T): T => structuredClone(value)
  const suppliers = seedSuppliers(today)
  const stock = seedStock(today, suppliers, SEED_PRODUCTS)
  const stockByProduct = new Map<number, number>()
  for (const b of stock.batches) stockByProduct.set(b.productId, (stockByProduct.get(b.productId) ?? 0) + b.onHandQty)
  const products = clone(SEED_PRODUCTS).map((p) => ({
    ...p,
    isSellable: p.isSellable ?? true,
    currentStock: stockByProduct.get(p.id as number) ?? 0,
  }))
  const tables: MockTables = {
    users: clone(SEED_USERS),
    passwords: Object.fromEntries(SEED_USERS.map((u) => [String(u.id), SEED_PASSWORD])),
    sessions: [],
    permissions,
    roles: seedRoles(permissions),
    auditLogs: seedAuditLogs(today, SEED_USERS),
    shifts: [],
    customers: clone(SEED_CUSTOMERS),
    categories: clone(SEED_CATEGORIES),
    brands: clone(SEED_BRANDS),
    products,
    loyaltyConfig: clone(SEED_LOYALTY_CONFIG),
    promotions: seedPromotions(today),
    orders: [],
    returns: [],
    returnPolicies: [{ id: 1, policyName: 'Tiêu chuẩn 7 ngày', maxReturnDays: 7, isDefault: true, status: 'ACTIVE' }],
    suppliers,
    purchaseOrders: stock.purchaseOrders,
    batches: stock.batches,
    stockTransfers: [],
    inventoryChecks: stock.inventoryChecks,
    disposals: stock.disposals,
    stockMovements: stock.stockMovements,
    systemSettings: { ...SEED_SYSTEM_SETTINGS },
    idempotencyKeys: {},
    counters: {},
  }
  // Vài khách tham gia gần đây để báo cáo khách hàng (REP-06) có dữ liệu "khách mới" theo kỳ.
  const joinedDaysAgo: Record<number, number> = { 4: 3, 5: 10, 6: 35 }
  for (const c of tables.customers) {
    const ago = joinedDaysAgo[c.id]
    if (ago !== undefined) c.joinedAt = toDateOnly(addDays(today, -ago))
  }
  seedSales(new MockTransaction(tables), today)
  // Hàng mẫu trên kệ sau các giao dịch mẫu; tổng tồn và thẻ kho giữ nguyên.
  const seedTransferLines: StockTransferLine[] = []
  for (const batch of tables.batches) {
    if (batch.onHandQty > 3 && batch.expDate >= toDateOnly(today) && !batch.lockedByCheckId) {
      const quantity = Math.floor(batch.onHandQty / 4)
      batch.warehouseQty = batch.onHandQty - quantity
      const product = tables.products.find((p) => p.id === batch.productId)
      seedTransferLines.push({
        batchId: batch.id, productId: batch.productId,
        sku: product?.sku ?? '', productName: product?.productName ?? '', lotCode: batch.lotCode,
        expDate: batch.expDate, quantity, warehouseBefore: batch.onHandQty, warehouseAfter: batch.warehouseQty,
        displayBefore: 0, displayAfter: quantity,
      })
    }
  }
  if (seedTransferLines.length > 0) {
    tables.stockTransfers.push({
      id: 1,
      transferCode: `DC${toDateOnly(today).replaceAll('-', '')}-001`,
      direction: 'WAREHOUSE_TO_DISPLAY',
      lines: seedTransferLines,
      lineCount: seedTransferLines.length,
      productCount: new Set(seedTransferLines.map((line) => line.productId)).size,
      totalQuantity: seedTransferLines.reduce((sum, line) => sum + line.quantity, 0),
      note: 'Điều chuyển hàng mẫu ra kệ trưng bày',
      createdAt: today.toISOString(),
      createdByName: 'Nhân viên kho (dữ liệu mẫu)',
    })
  }
  return tables
}

function readRaw<T>(key: string): T | undefined {
  const raw = localStorage.getItem(key)
  if (raw === null) return undefined
  return JSON.parse(raw) as T
}

function writeAll(tables: Partial<MockTables>): void {
  for (const [name, value] of Object.entries(tables)) {
    localStorage.setItem(keyOf(name), JSON.stringify(value))
  }
}

function ensureSeeded(): void {
  if (localStorage.getItem(META_KEY) === null) {
    writeAll(buildSeed())
    localStorage.setItem(META_KEY, JSON.stringify({ seededAt: new Date().toISOString() }))
    return
  }

  // Thêm mã quyền mới vào dữ liệu mock đã lưu, giữ các quyền vai trò đã chỉnh tay.
  const permissions = readRaw<MockPermission[]>(keyOf('permissions')) ?? []
  const existingCodes = new Set(permissions.map((permission) => permission.permissionCode))
  const missing = seedPermissions().filter((permission) => !existingCodes.has(permission.permissionCode))
  if (missing.length > 0) {
    let nextId = Math.max(0, ...permissions.map((permission) => permission.id))
    const added = missing.map((permission) => ({ ...permission, id: ++nextId }))
    const roles = readRaw<MockRole[]>(keyOf('roles')) ?? []
    for (const role of roles) {
      const defaults = DEFAULT_ROLE_PERMISSIONS[role.roleCode]
      role.permissionIds.push(...added.filter((permission) => defaults.includes(permission.permissionCode)).map((permission) => permission.id))
    }
    writeAll({ permissions: [...permissions, ...added], roles })
  }

  // Gỡ khóa thừa nếu lô vẫn giữ lockedByCheckId/displayLockedByCheckId của phiếu đã hoàn tất hoặc đã hủy.
  const batches = readRaw<Batch[]>(keyOf('batches'))
  const checks = readRaw<InventoryCheckDetail[]>(keyOf('inventoryChecks'))
  if (batches && checks) {
    const activeCheckIds = new Set(
      checks
        .filter((c) => c.recordType !== 'SCHEDULE' && (c.status === 'IN_PROGRESS' || c.status === 'WAITING_APPROVAL'))
        .map((c) => c.id)
    )
    let touched = false
    for (const batch of batches) {
      if (batch.lockedByCheckId && !activeCheckIds.has(batch.lockedByCheckId)) {
        batch.lockedByCheckId = null
        touched = true
      }
      if (batch.displayLockedByCheckId && !activeCheckIds.has(batch.displayLockedByCheckId)) {
        batch.displayLockedByCheckId = null
        touched = true
      }
    }
    if (touched) writeAll({ batches })
  }
}

/** Xóa toàn bộ dữ liệu mock (mọi phiên bản) rồi seed lại. */
export function resetMockDb(): void {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(KEY_PREFIX)) keys.push(key)
  }
  keys.forEach((k) => localStorage.removeItem(k))
  ensureSeeded()
}

/**
 * Giao dịch: đọc bản sao từng bảng, ghi vào vùng tạm; chỉ `commit()` mới ghi xuống
 * localStorage. Handler ném lỗi thì không ghi gì (luật 40).
 */
export class MockTransaction {
  private readonly cache = new Map<TableName, unknown>()
  private readonly dirty = new Set<TableName>()

  /** `memory` có giá trị thì chạy hoàn toàn trên bộ nhớ (dùng khi dựng seed), không chạm localStorage. */
  private readonly memory?: MockTables

  constructor(memory?: MockTables) {
    this.memory = memory
    if (!memory) ensureSeeded()
  }

  /** Bản sao có thể sửa trực tiếp; sửa xong gọi `write` hoặc `touch`. */
  read<K extends TableName>(table: K): MockTables[K] {
    if (this.memory) return this.memory[table]
    if (!this.cache.has(table)) {
      const stored = readRaw<MockTables[K]>(keyOf(table))
      this.cache.set(table, stored ?? buildSeed()[table])
    }
    return this.cache.get(table) as MockTables[K]
  }

  write<K extends TableName>(table: K, value: MockTables[K]): void {
    if (this.memory) {
      this.memory[table] = value
      return
    }
    this.cache.set(table, value)
    this.dirty.add(table)
  }

  /** Đánh dấu bảng đã sửa tại chỗ (qua tham chiếu từ `read`). */
  touch(table: TableName): void {
    if (this.memory) return
    this.read(table)
    this.dirty.add(table)
  }

  /** Sinh số tăng dần tất định theo tên bộ đếm, bắt đầu từ `start`. */
  nextSeq(name: string, start = 1): number {
    const counters = this.read('counters')
    const next = (counters[name] ?? start - 1) + 1
    counters[name] = next
    this.touch('counters')
    return next
  }

  commit(): void {
    const changed: Partial<MockTables> = {}
    for (const table of this.dirty) {
      ;(changed as Record<string, unknown>)[table] = this.cache.get(table)
    }
    writeAll(changed)
    this.dirty.clear()
  }
}
