import { z } from 'zod'
import type { StockTransfer, StockTransferLine } from '../../types/stock'
import { MockHttpError, ok, paginate, parseBody } from '../http'
import type { MockRoute } from '../router'
import { displayAvailable, findBatchById, nextTableId, warehouseAvailable } from '../stock-ledger'
import { toDateOnly, toIsoLocal } from '../time'

const lineSchema = z.object({ batchId: z.number().int().positive(), quantity: z.number().int().positive() })
const schema = z.object({
  direction: z.enum(['WAREHOUSE_TO_DISPLAY', 'DISPLAY_TO_WAREHOUSE']),
  note: z.string().trim().max(500).optional(),
  lines: z.array(lineSchema).min(1),
})
const legacySchema = z.object({
  direction: z.enum(['WAREHOUSE_TO_DISPLAY', 'DISPLAY_TO_WAREHOUSE']),
  batchId: z.number().int().positive(),
  quantity: z.number().int().positive(),
})

/** Đọc được cả phiếu một lô đã lưu trước khi mock hỗ trợ nhiều dòng. */
function normalizeTransfer(transfer: StockTransfer): StockTransfer {
  if (transfer.lines?.length) return transfer
  if (transfer.batchId === undefined) return { ...transfer, lines: [], lineCount: 0, productCount: 0, totalQuantity: 0 }
  const line: StockTransferLine = {
    batchId: transfer.batchId, productId: transfer.productId ?? 0, sku: transfer.sku ?? '',
    productName: transfer.productName ?? '', lotCode: transfer.lotCode ?? '', expDate: transfer.expDate ?? '',
    quantity: transfer.quantity ?? 0, warehouseBefore: transfer.warehouseBefore ?? 0,
    warehouseAfter: transfer.warehouseAfter ?? 0, displayBefore: transfer.displayBefore ?? 0,
    displayAfter: transfer.displayAfter ?? 0,
  }
  return { ...transfer, lines: [line], lineCount: 1, productCount: 1, totalQuantity: line.quantity }
}

/** Gộp các dòng seed cũ vốn được lưu thành nhiều phiếu giả, giữ nguyên dữ liệu mock khác. */
function transferDocuments(transfers: StockTransfer[]): StockTransfer[] {
  const documents: StockTransfer[] = []
  const seedGroups = new Map<string, StockTransfer[]>()
  for (const transfer of transfers) {
    if (!transfer.lines?.length && transfer.createdByName === 'Nhân viên kho (dữ liệu mẫu)') {
      const key = `${transfer.createdAt}|${transfer.direction}|${transfer.createdByName}`
      seedGroups.set(key, [...(seedGroups.get(key) ?? []), transfer])
    } else {
      documents.push(normalizeTransfer(transfer))
    }
  }
  for (const group of seedGroups.values()) {
    const first = group.reduce((earliest, transfer) => transfer.id < earliest.id ? transfer : earliest)
    const lines = group.flatMap((transfer) => normalizeTransfer(transfer).lines ?? [])
    documents.push({
      ...first,
      lines,
      lineCount: lines.length,
      productCount: new Set(lines.map((line) => line.productId)).size,
      totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
      note: first.note ?? 'Điều chuyển hàng mẫu ra kệ trưng bày',
    })
  }
  return documents
}

export const transferRoutes: MockRoute[] = [
  {
    method: 'GET', path: '/stock/transfers', permission: 'STOCK_TRANSFER_VIEW',
    handler: ({ db, query }) => {
      const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
      const direction = query.get('direction')
      const items = transferDocuments(db.read('stockTransfers')).filter((transfer) =>
        (!direction || direction === 'ALL' || transfer.direction === direction) &&
        (!keyword || [transfer.transferCode, ...(transfer.lines ?? []).flatMap((line) => [line.sku, line.productName, line.lotCode])]
          .some((value) => value.toLowerCase().includes(keyword)))
      ).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
      return ok(paginate(items, query), 'Lấy phiếu điều chuyển thành công')
    },
  },
  {
    method: 'GET', path: '/stock/transfers/:id', permission: 'STOCK_TRANSFER_VIEW',
    handler: ({ db, params }) => {
      const transfer = transferDocuments(db.read('stockTransfers')).find((item) => String(item.id) === params.id)
      if (!transfer) throw new MockHttpError(404, 'STK_TRANSFER_NOT_FOUND', 'Không tìm thấy phiếu điều chuyển')
      return ok(transfer, 'Lấy chi tiết phiếu điều chuyển thành công')
    },
  },
  {
    method: 'POST', path: '/stock/transfers', permission: 'STOCK_TRANSFER_CREATE',
    handler: ({ db, body, now, user }) => {
      const parsed = parseBody(z.union([schema, legacySchema]), body)
      const input = 'lines' in parsed ? parsed : { direction: parsed.direction, lines: [{ batchId: parsed.batchId, quantity: parsed.quantity }], note: undefined }
      const quantities = new Map<number, number>()
      for (const line of input.lines) quantities.set(line.batchId, (quantities.get(line.batchId) ?? 0) + line.quantity)

      // Kiểm tra toàn bộ phiếu trước khi đổi bất kỳ lô nào.
      const validated = [...quantities].map(([batchId, quantity]) => {
        const batch = findBatchById(db, batchId)
        if (batch.lockedByCheckId || batch.displayLockedByCheckId || db.read('inventoryChecks').some((check) => check.recordType === 'CHECK' && check.status === 'IN_PROGRESS' && check.checkType === 'DISPLAY' && check.productIds?.includes(batch.productId))) {
          throw new MockHttpError(409, 'STK_BATCH_LOCKED', `Lô ${batch.lotCode} đang khóa kiểm kê tại vị trí nguồn hoặc đích`)
        }
        if (input.direction === 'WAREHOUSE_TO_DISPLAY' && batch.expDate < toDateOnly(now)) {
          throw new MockHttpError(422, 'STK_BATCH_EXPIRED', `Lô ${batch.lotCode} đã hết hạn, không thể đưa ra kệ`)
        }
        const available = input.direction === 'WAREHOUSE_TO_DISPLAY' ? warehouseAvailable(batch) : displayAvailable(batch)
        if (quantity > available) throw new MockHttpError(422, 'STK_LOCATION_INSUFFICIENT', `Lô ${batch.lotCode} tại vị trí xuất chỉ còn ${available} sản phẩm`)
        return { batch, quantity }
      })

      const transfers = db.read('stockTransfers')
      const id = nextTableId(db, 'stockTransfer', transfers.reduce((max, transfer) => Math.max(max, transfer.id), 0))
      const products = db.read('products')
      const lines: StockTransferLine[] = validated.map(({ batch, quantity }) => {
        const product = products.find((item) => item.id === batch.productId)
        const warehouseBefore = batch.warehouseQty
        const displayBefore = batch.onHandQty - warehouseBefore
        batch.warehouseQty += input.direction === 'WAREHOUSE_TO_DISPLAY' ? -quantity : quantity
        return {
          batchId: batch.id, productId: batch.productId, sku: product?.sku ?? '',
          productName: product?.productName ?? '', lotCode: batch.lotCode, expDate: batch.expDate,
          quantity, warehouseBefore, warehouseAfter: batch.warehouseQty,
          displayBefore, displayAfter: batch.onHandQty - batch.warehouseQty,
        }
      })
      db.touch('batches')
      const first = lines[0]
      const transfer: StockTransfer = {
        id, transferCode: `DC${toDateOnly(now).replaceAll('-', '')}-${String(id).padStart(3, '0')}`,
        direction: input.direction, lines, lineCount: lines.length,
        productCount: new Set(lines.map((line) => line.productId)).size,
        totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
        note: input.note?.trim() || null, createdAt: toIsoLocal(now), createdByName: user?.fullName ?? '',
        // Các trường cũ giữ tương thích với client dùng API một dòng.
        batchId: first.batchId, productId: first.productId, sku: first.sku, productName: first.productName,
        lotCode: first.lotCode, expDate: first.expDate, quantity: first.quantity,
        warehouseBefore: first.warehouseBefore, warehouseAfter: first.warehouseAfter,
        displayBefore: first.displayBefore, displayAfter: first.displayAfter,
      }
      transfers.push(transfer)
      db.touch('stockTransfers')
      return ok(transfer, 'Đã lập phiếu điều chuyển hàng', 201)
    },
  },
]
