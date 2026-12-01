import { beforeEach, describe, expect, it } from 'vitest'
import { expectFail, freshDb, get, loginAs, post, send, put, type Page } from '../test/api-helpers'
import { MOCK_DB_VERSION, MockTransaction } from './db'

type Batch = { id: number; productId: number; lotCode: string; expDate: string; onHandQty: number; warehouseQty: number; displayQty: number; blockedQty: number; lockedByCheckId?: number | null; displayLockedByCheckId?: number | null }
const batch = (id: number) => get<Batch>(`/stock/batches/${id}`)

beforeEach(freshDb)

describe('Tồn kho và kệ trưng bày', () => {
  it('bổ sung quyền mới cho dữ liệu mock đã lưu mà giữ quyền chỉnh tay', () => {
    const key = (table: string) => `se100_mock_${table}_v${MOCK_DB_VERSION}`
    const permissions = JSON.parse(localStorage.getItem(key('permissions'))!) as { id: number; permissionCode: string }[]
    const roles = JSON.parse(localStorage.getItem(key('roles'))!) as { roleCode: string; permissionIds: number[] }[]
    const newIds = permissions.filter((item) => item.permissionCode.startsWith('STOCK_TRANSFER_')).map((item) => item.id)
    const importViewId = permissions.find((item) => item.permissionCode === 'STOCK_IMPORT_VIEW')!.id
    const inventory = roles.find((role) => role.roleCode === 'INVENTORY_STAFF')!
    inventory.permissionIds = inventory.permissionIds.filter((id) => id !== importViewId && !newIds.includes(id))
    localStorage.setItem(key('permissions'), JSON.stringify(permissions.filter((item) => !newIds.includes(item.id))))
    localStorage.setItem(key('roles'), JSON.stringify(roles))

    const db = new MockTransaction()
    const restored = db.read('permissions').filter((item) => item.permissionCode.startsWith('STOCK_TRANSFER_'))
    const restoredInventory = db.read('roles').find((role) => role.roleCode === 'INVENTORY_STAFF')!
    expect(restored.map((item) => item.permissionCode)).toEqual(['STOCK_TRANSFER_VIEW', 'STOCK_TRANSFER_CREATE'])
    expect(restored.every((item) => restoredInventory.permissionIds.includes(item.id))).toBe(true)
    expect(restoredInventory.permissionIds).not.toContain(importViewId)
  })

  it('quyền xem và lập phiếu điều chuyển độc lập với quyền nhập kho, xem tồn', async () => {
    await loginAs('admin')
    const grouped = await get<Record<string, { id: number; permissionCode: string }[]>>('/rbac/permissions')
    const permissions = Object.values(grouped).flat()
    const transferView = permissions.find((item) => item.permissionCode === 'STOCK_TRANSFER_VIEW')
    const transferCreate = permissions.find((item) => item.permissionCode === 'STOCK_TRANSFER_CREATE')
    expect(transferView && transferCreate).toBeTruthy()

    const roles = await get<{ id: number; roleCode: string; permissionIds: number[] }[]>('/rbac/roles')
    const inventory = roles.find((role) => role.roleCode === 'INVENTORY_STAFF')!
    expect(inventory.permissionIds).toContain(transferView!.id)
    expect(inventory.permissionIds).toContain(transferCreate!.id)
    await send(`/rbac/roles/${inventory.id}/permissions`, put({
      permissionIds: inventory.permissionIds.filter((id) => id !== transferCreate!.id),
    }))

    await loginAs('inventory01')
    await get('/stock/transfers')
    await get('/stock/batches')
    await expectFail('/stock/transfers', post({ direction: 'WAREHOUSE_TO_DISPLAY', batchId: 15, quantity: 1 }), 403, 'AUTH_FORBIDDEN')

    await loginAs('admin')
    await send(`/rbac/roles/${inventory.id}/permissions`, put({
      permissionIds: inventory.permissionIds.filter((id) => id !== transferView!.id),
    }))
    await loginAs('inventory01')
    await expectFail('/stock/transfers', undefined, 403, 'AUTH_FORBIDDEN')
    await get('/stock/batches')

    await loginAs('cashier01')
    await expectFail('/stock/transfers', undefined, 403, 'AUTH_FORBIDDEN')
  })

  it('mọi lô giữ tổng tồn = kho + kệ và không có số lượng âm', async () => {
    await loginAs('admin')
    for (const lot of (await get<Page<Batch>>('/stock/batches?pageSize=500')).items) {
      expect(lot.onHandQty).toBeGreaterThanOrEqual(0)
      expect(lot.warehouseQty).toBeGreaterThanOrEqual(0)
      expect(lot.displayQty).toBe(lot.onHandQty - lot.warehouseQty)
      expect(lot.displayQty).toBeGreaterThanOrEqual(0)
    }
  })

  it('danh sách sản phẩm tổng hợp riêng tổng tồn, tồn kho và tồn trưng bày', async () => {
    await loginAs('admin')
    const batches = (await get<Page<Batch>>('/stock/batches?pageSize=500')).items
    const products = (await get<Page<{ id: number; currentStock: number; warehouseQuantity: number; displayQuantity: number }>>('/products?pageSize=500')).items
    for (const product of products) {
      const lots = batches.filter((lot) => lot.productId === product.id)
      expect(product.currentStock).toBe(lots.reduce((sum, lot) => sum + lot.onHandQty, 0))
      expect(product.warehouseQuantity).toBe(lots.reduce((sum, lot) => sum + lot.warehouseQty, 0))
      expect(product.displayQuantity).toBe(product.currentStock - product.warehouseQuantity)
    }
  })

  it('kiểm kê trong kho chụp số lượng kho của từng lô', async () => {
    await loginAs('manager01')
    const batchToCheck = (await get<Page<Batch>>('/stock/batches?pageSize=500')).items.find((lot) => !lot.lockedByCheckId && lot.onHandQty !== lot.warehouseQty)
    expect(batchToCheck).toBeDefined()
    const schedule = await send<{ id: number; lines: { batchId: number; snapshotQty: number }[] }>(
      '/inventory-checks',
      post({ checkType: 'WAREHOUSE', scheduledAt: new Date().toISOString(), assignedTo: 4, batchIds: [batchToCheck?.id] })
    )
    expect(schedule.lines).toHaveLength(0)
    await loginAs('inventory01')
    const check = await send<typeof schedule>(`/inventory-checks/${schedule.id}/start`, post({}))
    expect(check.lines).toHaveLength(1)
    expect(check.lines[0]).toMatchObject({ batchId: batchToCheck?.id, snapshotQty: batchToCheck?.warehouseQty })
  })

  it('điều chuyển đổi vị trí, giữ tổng tồn và chặn vượt khả dụng', async () => {
    await loginAs('admin')
    const before = await batch(15)
    const transfer = await send<{ id: number; warehouseBefore: number; warehouseAfter: number; displayAfter: number }>('/stock/transfers', post({ direction: 'WAREHOUSE_TO_DISPLAY', batchId: 15, quantity: 3 }))
    const after = await batch(15)
    expect(after.onHandQty).toBe(before.onHandQty)
    expect(after.warehouseQty).toBe(before.warehouseQty - 3)
    expect(after.displayQty).toBe(before.displayQty + 3)
    expect(transfer).toMatchObject({ warehouseBefore: before.warehouseQty, warehouseAfter: after.warehouseQty, displayAfter: after.displayQty })
    expect((await get<Page<{ id: number }>>('/stock/transfers?pageSize=100')).items.some((t) => t.id === transfer.id)).toBe(true)
    await expectFail('/stock/transfers', post({ direction: 'DISPLAY_TO_WAREHOUSE', batchId: 15, quantity: after.displayQty + 1 }), 422, 'STK_LOCATION_INSUFFICIENT')
    expect((await batch(15)).onHandQty).toBe(before.onHandQty)
  })

  it('một phiếu điều chuyển gồm nhiều sản phẩm và lô, kiểm tra toàn bộ trước khi cập nhật', async () => {
    await loginAs('admin')
    const batches = (await get<Page<Batch>>('/stock/batches?pageSize=500')).items
    const usable = batches.filter((lot) => !lot.lockedByCheckId && lot.expDate >= new Date().toISOString().slice(0, 10) && lot.warehouseQty - lot.blockedQty > 1)
    const first = usable.find((lot) => usable.some((other) => other.id !== lot.id && other.productId === lot.productId))
    const second = usable.find((lot) => lot.id !== first?.id && lot.productId === first?.productId)
    const third = usable.find((lot) => lot.productId !== first?.productId)
    expect(first && second && third).toBeTruthy()
    const chosen = [first!, second!, third!]
    const created = await send<{ id: number; lines: { batchId: number; quantity: number }[]; productCount: number; totalQuantity: number; note: string }>(
      '/stock/transfers', post({ direction: 'WAREHOUSE_TO_DISPLAY', note: 'Bổ sung kệ', lines: chosen.map((lot) => ({ batchId: lot.id, quantity: 1 })) })
    )
    expect(created.lines).toHaveLength(3)
    expect(created.productCount).toBe(2)
    expect(created.totalQuantity).toBe(3)
    expect(created.note).toBe('Bổ sung kệ')
    expect((await get<{ lines: unknown[] }>(`/stock/transfers/${created.id}`)).lines).toHaveLength(3)
    for (const lot of chosen) {
      const after = await batch(lot.id)
      expect(after.onHandQty).toBe(lot.onHandQty)
      expect(after.warehouseQty).toBe(lot.warehouseQty - 1)
    }
    const beforeFailure = await batch(first!.id)
    await expectFail('/stock/transfers', post({ direction: 'WAREHOUSE_TO_DISPLAY', lines: [
      { batchId: first!.id, quantity: 1 },
      { batchId: second!.id, quantity: second!.warehouseQty + 1 },
    ] }), 422, 'STK_LOCATION_INSUFFICIENT')
    expect(await batch(first!.id)).toMatchObject(beforeFailure)
  })

  it('POS dùng FEFO đúng vị trí đã chọn và chỉ trừ kho khi tắt lấy hàng trên kệ', async () => {
    await loginAs('admin')
    const before = await batch(15)
    const productLots = (await get<Page<Batch>>(`/stock/batches?productId=${before.productId}&pageSize=100`)).items
    const displayAvailable = productLots.reduce((n, lot) => n + lot.displayQty, 0)
    await loginAs('cashier01')
    await send('/shifts/open', post({ openingCash: 0 }))
    const cart = { items: [{ productId: before.productId, quantity: displayAvailable + 1, takeFromDisplay: true }] }
    const quote = await send<{ issues: { message: string }[] }>('/orders/quote', post(cart))
    expect(quote.issues[0]?.message).toContain('trên kệ')
    const shelfSale = await send<{ lines: { batchId: number; quantity: number }[] }>('/orders/complete', post({ items: [{ productId: before.productId, quantity: 1, takeFromDisplay: true }], paymentMethod: 'CARD' }))
    expect(shelfSale.lines[0].batchId).toBe(15)
    await loginAs('admin')
    const afterShelf = await batch(15)
    expect(afterShelf.onHandQty).toBe(before.onHandQty - 1)
    expect(afterShelf.warehouseQty).toBe(before.warehouseQty)
    await loginAs('cashier01')
    await send('/orders/complete', post({ items: [{ productId: before.productId, quantity: 1, takeFromDisplay: false }], paymentMethod: 'CARD' }))
    await loginAs('admin')
    const afterWarehouse = await batch(15)
    expect(afterWarehouse.onHandQty).toBe(afterShelf.onHandQty - 1)
    expect(afterWarehouse.warehouseQty).toBe(afterShelf.warehouseQty - 1)
  })

  it('kiểm kê kệ gộp theo sản phẩm, xác minh lô khi hoàn tất', async () => {
    await loginAs('manager01')
    const before = await batch(15)
    const schedule = await send<{ id: number; lines: { id: number; snapshotQty: number; lotCode: string }[] }>('/inventory-checks', post({ checkType: 'DISPLAY', scheduledAt: new Date().toISOString(), assignedTo: 4, batchIds: [15] }))
    await loginAs('inventory01')
    const check = await send<typeof schedule>(`/inventory-checks/${schedule.id}/start`, post({}))
    expect(check.lines).toHaveLength(1)
    expect(check.lines[0].lotCode).toBe('')
    await expectFail(`/inventory-checks/${check.id}/submit`, post({ lines: [{ lineId: check.lines[0].id, countedQty: check.lines[0].snapshotQty - 1 }] }), 422, 'STK_VERIFY_REQUIRED')
    const submitted = await send<{ status: string }>(`/inventory-checks/${check.id}/submit`, post({ lines: [{ lineId: check.lines[0].id, countedQty: check.lines[0].snapshotQty - 1, verifiedLots: [{ batchId: 15, quantityChange: -1 }] }] }))
    expect(submitted.status).toBe('COMPLETED')
    const after = await batch(15)
    expect(after.onHandQty).toBe(before.onHandQty - 1)
    expect(after.warehouseQty).toBe(before.warehouseQty)
  })

  it('khóa đúng vị trí: kệ đang kiểm vẫn nhập kho được, nhưng chặn điều chuyển và bán từ kệ', async () => {
    await loginAs('manager01')
    const before = await batch(15)
    const schedule = await send<{ id: number }>('/inventory-checks', post({ checkType: 'DISPLAY', scheduledAt: new Date().toISOString(), assignedTo: 4, productIds: [before.productId], batchIds: [] }))
    await loginAs('inventory01')
    const check = await send<{ id: number }>(`/inventory-checks/${schedule.id}/start`, post({}))
    expect((await batch(15)).displayLockedByCheckId).toBe(check.id)
    expect((await batch(15)).lockedByCheckId).toBeNull()

    await loginAs('admin')
    await expectFail('/stock/transfers', post({ direction: 'WAREHOUSE_TO_DISPLAY', batchId: 15, quantity: 1 }), 409, 'STK_BATCH_LOCKED')
    const po = await send<{ id: number }>('/purchase-orders', post({ supplierId: 1, lines: [{ productId: before.productId, lotCode: before.lotCode, expDate: before.expDate, quantity: 1, unitCost: 620000 }] }))
    await send(`/purchase-orders/${po.id}/confirm`, post({}, { 'Idempotency-Key': 'display-check-import' }))
    expect((await batch(15)).warehouseQty).toBe(before.warehouseQty + 1)

    await loginAs('cashier01')
    await send('/shifts/open', post({ openingCash: 0 }))
    const shelfQuote = await send<{ issues: unknown[] }>('/orders/quote', post({ items: [{ productId: before.productId, quantity: 1, takeFromDisplay: true }] }))
    expect(shelfQuote.issues.length).toBeGreaterThan(0)
    await send('/orders/complete', post({ items: [{ productId: before.productId, quantity: 1, takeFromDisplay: false }], paymentMethod: 'CARD' }))
    await loginAs('admin')
    expect((await batch(15)).displayLockedByCheckId).toBe(check.id)
  })

  it('chọn sản phẩm để kiểm kê trưng bày tạo một dòng từ tổng tồn các lô', async () => {
    await loginAs('manager01')
    const batches = (await get<Page<Batch>>('/stock/batches?pageSize=500')).items
    const productId = batches.find((candidate) => {
      const lots = batches.filter((lot) => lot.productId === candidate.productId)
      return lots.length > 1 && lots.every((lot) => !lot.lockedByCheckId)
    })?.productId
    expect(productId).toBeDefined()
    const productLots = batches.filter((lot) => lot.productId === productId)
    const expectedDisplay = productLots.reduce((sum, lot) => sum + lot.onHandQty - lot.warehouseQty, 0)
    const schedule = await send<{ id: number; lines: { productId: number; batchId: number; lotCode: string; expDate: string; snapshotQty: number }[] }>(
      '/inventory-checks',
      post({ checkType: 'DISPLAY', scheduledAt: new Date().toISOString(), assignedTo: 4, batchIds: [], productIds: [productId] })
    )
    await loginAs('inventory01')
    const check = await send<typeof schedule>(`/inventory-checks/${schedule.id}/start`, post({}))
    expect(check.lines).toHaveLength(1)
    expect(check.lines[0]).toMatchObject({ productId, batchId: 0, lotCode: '', expDate: '', snapshotQty: expectedDisplay })
  })
})
