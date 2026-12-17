import { z } from 'zod'
import type {
  InventoryCheck,
  InventoryCheckAssignee,
  InventoryCheckDetail,
  InventoryCheckLine,
} from '../../types/inventory'
import type { MockTransaction } from '../db'
import { MockHttpError, keywordOf, notFound, ok, paginate, parseBody } from '../http'
import { permissionsOfUser, type MockRoute } from '../router'
import { toDateOnly, toIsoLocal } from '../time'
import { applyStockChange, findBatchById, nextTableId } from '../stock-ledger'

const createSchema = z.object({
  checkType: z.enum(['WAREHOUSE', 'DISPLAY'], { error: 'Vui lòng chọn loại kiểm kê' }).default('WAREHOUSE'),
  scheduledAt: z.string().trim().min(1, 'Vui lòng chọn thời gian dự kiến kiểm kê'),
  assignedTo: z.number({ error: 'Vui lòng chọn nhân viên kiểm kê' }).int().positive('Vui lòng chọn nhân viên kiểm kê'),
  scopeNote: z.string().trim().max(255, 'Ghi chú phạm vi tối đa 255 ký tự').optional(),
  batchIds: z.array(z.number().int().positive()).default([]),
  productIds: z.array(z.number().int().positive()).default([]),
})

const countsSchema = z.object({
  lines: z.array(
    z.object({
      lineId: z.number().int().positive(),
      countedQty: z
        .number({ error: 'Số đếm phải là số' })
        .int('Số đếm phải là số nguyên')
        .min(0, 'Số đếm không được âm')
        .nullable(),
      note: z.string().trim().max(255).optional(),
      verifiedLots: z.array(z.object({ batchId: z.number().int().positive(), quantityChange: z.number().int() })).optional(),
    })
  ),
})

const rejectSchema = z.object({ reason: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối') })
const cancelSchema = z.object({ reason: z.string().trim().min(1, 'Vui lòng nhập lý do hủy') })

function findCheck(db: MockTransaction, id: string): InventoryCheckDetail {
  const found = db.read('inventoryChecks').find((c) => String(c.id) === id || c.checkCode === id)
  if (!found) throw notFound('STK_CHECK_NOT_FOUND', 'Không tìm thấy phiếu kiểm kho')
  return found
}

function assertStatus(check: InventoryCheckDetail, allowed: InventoryCheckDetail['status'][], code: string, message: string) {
  if (!allowed.includes(check.status)) throw new MockHttpError(409, code, message)
}

function assertAssignedInventoryStaff(check: InventoryCheckDetail, userId: number | undefined): void {
  if (check.assignedTo && userId !== check.assignedTo) {
    throw new MockHttpError(403, 'AUTH_FORBIDDEN', 'Chỉ nhân viên kho được phân công mới có quyền thực hiện kiểm kê phiếu này')
  }
}

function assertCanRead(db: MockTransaction, check: InventoryCheckDetail, user: Parameters<typeof permissionsOfUser>[1] | null): void {
  if (user && !permissionsOfUser(db, user).includes('STOCK_ADJUST_APPROVE') && check.assignedTo !== user.id) {
    throw new MockHttpError(403, 'AUTH_FORBIDDEN', 'Chỉ xem được lịch và phiếu kiểm kê được phân công')
  }
}

/** Cập nhật các số tổng hợp lưu trong header từ các dòng. */
function refreshTotals(check: InventoryCheckDetail): void {
  const counted = check.lines.filter((l) => l.differenceQty !== null)
  check.lineCount = check.lines.length
  check.differenceLineCount = counted.filter((l) => l.differenceQty !== 0).length
  check.totalDifference = counted.reduce((n, l) => n + (l.differenceQty ?? 0), 0)
}

/** Gỡ khóa mọi lô đang bị phiếu này khóa. */
function unlockBatches(db: MockTransaction, checkId: number): void {
  for (const batch of db.read('batches')) {
    if (batch.lockedByCheckId === checkId) batch.lockedByCheckId = null
    if (batch.displayLockedByCheckId === checkId) batch.displayLockedByCheckId = null
  }
  db.touch('batches')
}

function toHeader(check: InventoryCheckDetail): InventoryCheck {
  const { lines: _lines, ...header } = check
  void _lines
  return header
}

function nextCheckCode(db: MockTransaction, now: Date): string {
  const prefix = `CHK${toDateOnly(now).replaceAll('-', '')}-`
  const used = db.read('inventoryChecks').filter((c) => c.checkCode.startsWith(prefix)).length
  return `${prefix}${String(used + 1).padStart(2, '0')}`
}

function nextScheduleCode(db: MockTransaction, now: Date): string {
  const prefix = `SCH${toDateOnly(now).replaceAll('-', '')}-`
  const used = db.read('inventoryChecks').filter((c) => c.checkCode.startsWith(prefix)).length
  return `${prefix}${String(used + 1).padStart(2, '0')}`
}

export const inventoryCheckRoutes: MockRoute[] = [
  {
    method: 'GET',
    path: '/inventory-checks/assignees',
    permission: ['STOCK_ADJUST_APPROVE', 'STOCK_CHECK_VIEW'],
    handler: ({ db }) => {
      const assignees: InventoryCheckAssignee[] = db
        .read('users')
        .filter((u) => u.status === 'ACTIVE' && u.roles.includes('INVENTORY_STAFF'))
        .map((u) => ({
          id: u.id,
          employeeCode: u.employeeCode,
          fullName: u.fullName,
          username: u.username,
        }))
      return ok(assignees, 'Lấy danh sách nhân viên kho thành công')
    },
  },
  {
    method: 'GET',
    path: '/inventory-checks',
    permission: 'STOCK_CHECK_VIEW',
    handler: ({ db, query, user }) => {
      const kw = keywordOf(query)
      const status = query.get('status')
      const checkType = query.get('checkType')
      const recordType = query.get('recordType')
      const items = db
        .read('inventoryChecks')
        .filter(
          (c) =>
            (!recordType || c.recordType === recordType || (!c.recordType && recordType === 'CHECK')) &&
            (!user || permissionsOfUser(db, user).includes('STOCK_ADJUST_APPROVE') || c.assignedTo === user.id) &&
            (!kw ||
              c.checkCode.toLowerCase().includes(kw) ||
              (c.scopeNote ?? '').toLowerCase().includes(kw) ||
              (c.assignedToName ?? '').toLowerCase().includes(kw)) &&
            (!status || status === 'ALL' || c.status === status) &&
            (!checkType || checkType === 'ALL' || c.checkType === checkType)
        )
        .sort((a, b) => b.snapshotAt.localeCompare(a.snapshotAt) || b.id - a.id)
        .map((check) => ({ ...toHeader(check),
          scheduleCode: check.scheduleId ? db.read('inventoryChecks').find((item) => item.id === check.scheduleId)?.checkCode ?? null : null,
          linkedCheckId: check.recordType === 'SCHEDULE' ? db.read('inventoryChecks').filter((item) => item.scheduleId === check.id && item.status !== 'CANCELLED').at(-1)?.id ?? null : null,
        }))
      return ok(paginate(items, query), 'Lấy danh sách phiếu kiểm kho thành công')
    },
  },
  {
    method: 'GET',
    path: '/inventory-checks/:id',
    permission: 'STOCK_CHECK_VIEW',
    handler: ({ db, params, user }) => {
      const check = findCheck(db, params.id)
      assertCanRead(db, check, user)
      return ok(check, 'Lấy chi tiết kiểm kê thành công')
    },
  },
  {
    method: 'GET',
    path: '/inventory-checks/:id/history',
    permission: 'STOCK_CHECK_VIEW',
    handler: ({ db, params, user }) => {
      const schedule = findCheck(db, params.id)
      assertCanRead(db, schedule, user)
      if (schedule.recordType !== 'SCHEDULE') throw new MockHttpError(422, 'STK_SCHEDULE_REQUIRED', 'Cần chọn lịch kiểm kê')
      return ok(db.read('inventoryChecks').filter((check) => check.scheduleId === schedule.id).map(toHeader), 'Lấy các phiếu của lịch kiểm kê thành công')
    },
  },
  {
    // Quản lý chỉ lên lịch; chụp tồn và khóa lô khi nhân viên bắt đầu phiếu.
    method: 'POST',
    path: '/inventory-checks',
    permission: 'STOCK_ADJUST_APPROVE',
    handler: ({ db, body, now, user }) => {
      const input = parseBody(createSchema, body)
      const assignee = db.read('users').find((u) => u.id === input.assignedTo)
      if (!assignee || assignee.status !== 'ACTIVE' || !assignee.roles.includes('INVENTORY_STAFF')) {
        throw new MockHttpError(422, 'STK_CHECK_ASSIGNEE_INVALID', 'Nhân viên được phân công phải là nhân viên kho đang hoạt động')
      }

      const checks = db.read('inventoryChecks')
      const id = nextTableId(db, 'inventoryCheck', checks.reduce((m, c) => Math.max(m, c.id), 0))
      const uniqueIds = [...new Set(input.batchIds)]
      const uniqueProductIds = [...new Set(input.productIds)]
      if (input.checkType === 'WAREHOUSE' && uniqueIds.length === 0) {
        throw new MockHttpError(422, 'STK_CHECK_SCOPE_REQUIRED', 'Chọn ít nhất một lô để kiểm kê trong kho')
      }
      if (input.checkType === 'DISPLAY' && uniqueProductIds.length === 0 && uniqueIds.length === 0) {
        throw new MockHttpError(422, 'STK_CHECK_SCOPE_REQUIRED', 'Chọn ít nhất một sản phẩm để kiểm kê trưng bày')
      }
      const selectedBatches = uniqueProductIds.length > 0 && input.checkType === 'DISPLAY'
        ? db.read('batches').filter((batch) => uniqueProductIds.includes(batch.productId))
        : uniqueIds.map((batchId) => findBatchById(db, batchId))
      if (input.checkType === 'DISPLAY' && uniqueProductIds.some((productId) => !selectedBatches.some((batch) => batch.productId === productId))) {
        throw new MockHttpError(422, 'STK_CHECK_PRODUCT_NO_BATCH', 'Sản phẩm kiểm kê trưng bày phải có ít nhất một lô hàng')
      }
      const schedule: InventoryCheckDetail = {
        id,
        checkCode: nextScheduleCode(db, now),
        recordType: 'SCHEDULE',
        scheduleId: null,
        batchIds: input.checkType === 'WAREHOUSE' ? uniqueIds : [],
        productIds: input.checkType === 'DISPLAY' ? [...new Set(selectedBatches.map((batch) => batch.productId))] : [],
        checkType: input.checkType,
        scheduledAt: input.scheduledAt,
        assignedTo: assignee.id,
        assignedToName: assignee.fullName,
        scopeNote: input.scopeNote || null,
        status: 'SCHEDULED',
        snapshotAt: toIsoLocal(now),
        createdBy: user?.id ?? 0,
        createdByName: user?.fullName ?? '',
        submittedAt: null,
        approvedBy: null,
        approvedByName: null,
        approvedAt: null,
        rejectReason: null,
        lineCount: input.checkType === 'DISPLAY' ? new Set(selectedBatches.map((batch) => batch.productId)).size : selectedBatches.length,
        differenceLineCount: 0,
        totalDifference: 0,
        lines: [],
      }
      db.write('inventoryChecks', [...checks, schedule])
      return ok(schedule, 'Đã lên lịch kiểm kê và phân công nhân viên kho', 201)
    },
  },
  {
    method: 'PUT',
    path: '/inventory-checks/:id',
    permission: 'STOCK_ADJUST_APPROVE',
    handler: ({ db, params, body }) => {
      const schedule = findCheck(db, params.id)
      if (schedule.recordType !== 'SCHEDULE' || schedule.status !== 'SCHEDULED' || db.read('inventoryChecks').some((item) => item.scheduleId === schedule.id && item.status !== 'CANCELLED')) {
        throw new MockHttpError(409, 'STK_SCHEDULE_USED', 'Chỉ sửa được lịch chưa thực hiện')
      }
      const input = parseBody(createSchema, body)
      const assignee = db.read('users').find((item) => item.id === input.assignedTo && item.status === 'ACTIVE' && item.roles.includes('INVENTORY_STAFF'))
      if (!assignee) throw new MockHttpError(422, 'STK_CHECK_ASSIGNEE_INVALID', 'Nhân viên kiểm kê không hợp lệ')
      const batchIds = [...new Set(input.batchIds)]
      const productIds = [...new Set(input.productIds)]
      if (input.checkType === 'WAREHOUSE' && !batchIds.length || input.checkType === 'DISPLAY' && !productIds.length) {
        throw new MockHttpError(422, 'STK_CHECK_SCOPE_REQUIRED', 'Chọn phạm vi kiểm kê')
      }
      batchIds.forEach((id) => findBatchById(db, id))
      if (productIds.some((id) => !db.read('batches').some((batch) => batch.productId === id))) {
        throw new MockHttpError(422, 'STK_CHECK_PRODUCT_NO_BATCH', 'Sản phẩm chưa có lô hàng')
      }
      Object.assign(schedule, {
        checkType: input.checkType, scheduledAt: input.scheduledAt, assignedTo: assignee.id,
        assignedToName: assignee.fullName, scopeNote: input.scopeNote || null,
        batchIds: input.checkType === 'WAREHOUSE' ? batchIds : [],
        productIds: input.checkType === 'DISPLAY' ? productIds : [],
        lineCount: input.checkType === 'WAREHOUSE' ? batchIds.length : productIds.length,
      })
      db.touch('inventoryChecks')
      return ok(schedule, 'Đã cập nhật lịch kiểm kê')
    },
  },
  {
    method: 'POST',
    path: '/inventory-checks/:id/start',
    permission: 'STOCK_CHECK_CREATE',
    handler: ({ db, params, now, user }) => {
      const schedule = findCheck(db, params.id)
      if (schedule.recordType !== 'SCHEDULE') throw new MockHttpError(422, 'STK_SCHEDULE_REQUIRED', 'Cần chọn lịch kiểm kê')
      assertAssignedInventoryStaff(schedule, user?.id)
      const checks = db.read('inventoryChecks')
      if (checks.some((c) => c.scheduleId === schedule.id && c.status === 'IN_PROGRESS')) {
        throw new MockHttpError(409, 'STK_SCHEDULE_USED', 'Lịch đã có phiếu kiểm kê chưa hủy')
      }
      assertStatus(schedule, ['SCHEDULED'], 'STK_SCHEDULE_UNAVAILABLE', 'Lịch kiểm kê không còn chờ thực hiện')
      const scopeBatches = schedule.checkType === 'DISPLAY'
        ? db.read('batches').filter((b) => schedule.productIds?.includes(b.productId))
        : (schedule.batchIds ?? []).map((id) => findBatchById(db, id))
      if (!scopeBatches.length || (schedule.checkType === 'DISPLAY' && schedule.productIds?.some((id) => !scopeBatches.some((b) => b.productId === id)))) {
        throw new MockHttpError(422, 'STK_CHECK_SCOPE_UNAVAILABLE', 'Phạm vi kiểm kê không còn lô hợp lệ')
      }
      const activeIds = new Set(
        checks
          .filter((c) => c.recordType !== 'SCHEDULE' && (c.status === 'IN_PROGRESS' || c.status === 'WAITING_APPROVAL'))
          .map((c) => c.id)
      )
      for (const batch of scopeBatches) {
        if (batch.lockedByCheckId && !activeIds.has(batch.lockedByCheckId)) batch.lockedByCheckId = null
        if (batch.displayLockedByCheckId && !activeIds.has(batch.displayLockedByCheckId)) batch.displayLockedByCheckId = null
        if (schedule.checkType === 'DISPLAY' ? batch.displayLockedByCheckId : batch.lockedByCheckId) {
          throw new MockHttpError(409, 'STK_BATCH_LOCKED', `Lô ${batch.lotCode} đang bị khóa tại vị trí kiểm kê`)
        }
      }
      const id = nextTableId(db, 'inventoryCheck', checks.reduce((m, c) => Math.max(m, c.id), 0))
      let lineId = checks.reduce((m, c) => Math.max(m, ...c.lines.map((l) => l.id), 0), 0)
      const products = db.read('products')
      const lineBatches = schedule.checkType === 'DISPLAY'
        ? [...new Map(scopeBatches.map((b) => [b.productId, b])).values()]
        : scopeBatches
      const lines: InventoryCheckLine[] = lineBatches.map((batch) => {
        const product = products.find((p) => p.id === batch.productId)
        return {
          id: ++lineId,
          batchId: schedule.checkType === 'DISPLAY' ? 0 : batch.id,
          productId: batch.productId,
          sku: product?.sku ?? '', productName: product?.productName ?? '',
          lotCode: schedule.checkType === 'DISPLAY' ? '' : batch.lotCode,
          expDate: schedule.checkType === 'DISPLAY' ? '' : batch.expDate,
          snapshotQty: schedule.checkType === 'DISPLAY'
            ? scopeBatches.filter((b) => b.productId === batch.productId).reduce((n, b) => n + b.onHandQty - b.warehouseQty, 0)
            : batch.warehouseQty,
          countedQty: null, differenceQty: null, note: null,
        }
      })
      for (const batch of scopeBatches) {
        if (schedule.checkType === 'DISPLAY') batch.displayLockedByCheckId = id
        else batch.lockedByCheckId = id
      }
      db.touch('batches')
      const check: InventoryCheckDetail = {
        id, checkCode: nextCheckCode(db, now), recordType: 'CHECK', scheduleId: schedule.id,
        batchIds: schedule.batchIds, productIds: schedule.productIds,
        checkType: schedule.checkType, scheduledAt: schedule.scheduledAt,
        assignedTo: schedule.assignedTo, assignedToName: schedule.assignedToName,
        scopeNote: schedule.scopeNote, status: 'IN_PROGRESS', snapshotAt: toIsoLocal(now),
        createdBy: user?.id ?? 0, createdByName: user?.fullName ?? '',
        submittedAt: null, approvedBy: null, approvedByName: null, approvedAt: null,
        rejectReason: null, lineCount: lines.length, differenceLineCount: 0, totalDifference: 0, lines,
      }
      schedule.status = 'IN_PROGRESS'
      db.write('inventoryChecks', [...checks, check])
      return ok(check, 'Đã tạo phiếu kiểm kê, chụp tồn và khóa lô', 201)
    },
  },
  {
    // Nhân viên kho được phân công lưu nháp số đếm & ghi chú.
    method: 'PUT',
    path: '/inventory-checks/:id/counts',
    permission: 'STOCK_CHECK_CREATE',
    handler: ({ db, params, body, user }) => {
      const input = parseBody(countsSchema, body)
      const check = findCheck(db, params.id)
      if (check.recordType === 'SCHEDULE') {
        throw new MockHttpError(422, 'STK_CHECK_REQUIRED', 'Chỉ nhập kết quả trên phiếu kiểm kê, không phải lịch kiểm kê')
      }
      assertStatus(check, ['IN_PROGRESS'], 'STK_CHECK_NOT_IN_PROGRESS', 'Phiếu không còn ở trạng thái đang kiểm')
      assertAssignedInventoryStaff(check, user?.id)
      for (const entry of input.lines) {
        const line = check.lines.find((l) => l.id === entry.lineId)
        if (!line) throw notFound('STK_CHECK_LINE_NOT_FOUND', `Không tìm thấy dòng kiểm kê ${entry.lineId}`)
        line.countedQty = entry.countedQty
        line.note = entry.note || null
      }
      db.touch('inventoryChecks')
      return ok(check, 'Đã lưu nháp kết quả kiểm đếm')
    },
  },
  {
    // Nhân viên kho hoàn tất kiểm kê: không cần bước duyệt, tự động điều chỉnh tồn kho nếu có chênh lệch.
    method: 'POST',
    path: '/inventory-checks/:id/submit',
    permission: 'STOCK_CHECK_CREATE',
    handler: ({ db, params, body, now, user }) => {
      const check = findCheck(db, params.id)
      if (check.recordType === 'SCHEDULE') {
        throw new MockHttpError(422, 'STK_CHECK_REQUIRED', 'Chỉ hoàn tất trên phiếu kiểm kê, không phải lịch kiểm kê')
      }
      assertStatus(check, ['IN_PROGRESS'], 'STK_CHECK_NOT_IN_PROGRESS', 'Phiếu không còn ở trạng thái đang kiểm')
      assertAssignedInventoryStaff(check, user?.id)
      const submittedLines = body !== undefined && body !== null ? parseBody(countsSchema, body).lines : []
      if (submittedLines.length) {
        submittedLines.forEach((entry) => {
          const line = check.lines.find((l) => l.id === entry.lineId)
          if (line) {
            line.countedQty = entry.countedQty
            line.note = entry.note || null
          }
        })
      }
      const missing = check.lines.filter((l) => l.countedQty === null)
      if (missing.length > 0) {
        throw new MockHttpError(
          422,
          'STK_CHECK_INCOMPLETE',
          `Còn ${missing.length} dòng chưa nhập số đếm (ô trống không được hiểu là 0)`
        )
      }
      for (const line of check.lines) line.differenceQty = (line.countedQty as number) - line.snapshotQty
      refreshTotals(check)
      check.submittedAt = toIsoLocal(now)
      const schedule = db.read('inventoryChecks').find((item) => item.id === check.scheduleId)
      if (check.differenceLineCount === 0) {
        unlockBatches(db, check.id)
        check.status = 'NO_DIFFERENCE'
        if (schedule) {
          schedule.status = 'COMPLETED'
          schedule.submittedAt = check.submittedAt
        }
        db.touch('inventoryChecks')
        return ok(check, 'Không có chênh lệch, phiếu kiểm kê đã hoàn tất')
      }

      if (check.checkType === 'DISPLAY') {
        for (const line of check.lines) {
          if (!line.differenceQty) continue
          const allocations = submittedLines.find((item) => item.lineId === line.id)?.verifiedLots ?? []
          if (allocations.reduce((sum, item) => sum + item.quantityChange, 0) !== line.differenceQty || !allocations.length) {
            throw new MockHttpError(422, 'STK_VERIFY_REQUIRED', `Cần xác minh lô cho ${line.productName}`)
          }
          const seen = new Set<number>()
          for (const allocation of allocations) {
            const batch = findBatchById(db, allocation.batchId)
            if (seen.has(batch.id) || batch.productId !== line.productId || batch.onHandQty - batch.warehouseQty + allocation.quantityChange < 0 || batch.onHandQty + allocation.quantityChange < batch.warehouseQty) {
              throw new MockHttpError(422, 'STK_VERIFY_INVALID', `Phân bổ lô của ${line.productName} không hợp lệ`)
            }
            seen.add(batch.id)
          }
          line.verifiedLots = allocations.filter((item) => item.quantityChange !== 0).map((item) => ({ ...item, lotCode: findBatchById(db, item.batchId).lotCode }))
        }
        for (const line of check.lines) {
          for (const allocation of line.verifiedLots ?? []) {
            applyStockChange(db, { batch: findBatchById(db, allocation.batchId), change: allocation.quantityChange, location: 'DISPLAY', referenceType: 'CHECK_ADJUST', referenceId: check.id, reason: `Kiểm kê trưng bày ${check.checkCode}`, userId: user?.id, now })
          }
        }
        unlockBatches(db, check.id)
        check.status = 'COMPLETED'
        if (schedule) {
          schedule.status = 'COMPLETED'
          schedule.submittedAt = check.submittedAt
        }
        db.touch('inventoryChecks')
        return ok(check, 'Đã hoàn tất kiểm kê trưng bày và điều chỉnh tồn')
      }

      unlockBatches(db, check.id)

      for (const line of check.lines) {
        if (!line.differenceQty) continue
        applyStockChange(db, {
          batch: findBatchById(db, line.batchId),
          change: line.differenceQty,
          referenceType: 'CHECK_ADJUST',
          referenceId: check.id,
          reason: `Điều chỉnh theo phiếu kiểm kê ${check.checkCode}${line.note ? `: ${line.note}` : ''}`,
          userId: user?.id,
          now,
        })
      }
      check.status = 'COMPLETED'
      if (schedule) {
        schedule.status = 'COMPLETED'
        schedule.submittedAt = check.submittedAt
      }
      check.approvedBy = user?.id ?? null
      check.approvedByName = user?.fullName ?? null
      check.approvedAt = toIsoLocal(now)
      db.touch('inventoryChecks')
      return ok(check, 'Đã hoàn tất kiểm kê và tự động điều chỉnh tồn kho')
    },
  },
  {
    method: 'PUT', path: '/inventory-checks/:id/verify-lots', permission: 'STOCK_ADJUST_APPROVE',
    handler: ({ db, params, body }) => {
      const input = parseBody(z.object({ lines: z.array(z.object({ lineId: z.number().int(), lots: z.array(z.object({ batchId: z.number().int().positive(), quantityChange: z.number().int() })) })) }), body)
      const check = findCheck(db, params.id)
      assertStatus(check, ['WAITING_APPROVAL'], 'STK_CHECK_NOT_WAITING', 'Phiếu không chờ duyệt')
      if (check.checkType !== 'DISPLAY') throw new MockHttpError(422, 'STK_CHECK_TYPE_INVALID', 'Chỉ xác minh lô cho kiểm kê trưng bày')
      for (const line of check.lines) {
        if (!line.differenceQty) continue
        const verified = input.lines.find((entry) => entry.lineId === line.id)
        if (!verified || verified.lots.reduce((n, lot) => n + lot.quantityChange, 0) !== line.differenceQty) {
          throw new MockHttpError(422, 'STK_VERIFY_MISMATCH', `Phân bổ của ${line.productName} phải bằng chênh lệch ${line.differenceQty}`)
        }
        const unique = new Set<number>()
        for (const lot of verified.lots) {
          const batch = findBatchById(db, lot.batchId)
          if (unique.has(batch.id) || batch.productId !== line.productId || batch.onHandQty - batch.warehouseQty + lot.quantityChange < 0 || batch.onHandQty + lot.quantityChange < batch.warehouseQty) {
            throw new MockHttpError(422, 'STK_VERIFY_INVALID', `Phân bổ lô của ${line.productName} không hợp lệ`)
          }
          unique.add(batch.id)
        }
        line.verifiedLots = verified.lots.filter((lot) => lot.quantityChange !== 0).map((lot) => ({ ...lot, lotCode: findBatchById(db, lot.batchId).lotCode }))
      }
      db.touch('inventoryChecks')
      return ok(check, 'Đã xác minh phân bổ lô')
    },
  },
  {
    method: 'POST',
    path: '/inventory-checks/:id/cancel',
    permission: ['STOCK_ADJUST_APPROVE', 'STOCK_CHECK_CREATE'],
    handler: ({ db, params, body, user }) => {
      const check = findCheck(db, params.id)
      assertStatus(check, check.recordType === 'SCHEDULE' ? ['SCHEDULED'] : ['IN_PROGRESS'], 'STK_CHECK_NOT_IN_PROGRESS', 'Chỉ hủy được lịch chưa thực hiện hoặc phiếu đang kiểm')
      if (check.recordType === 'SCHEDULE') {
        if (!user || !permissionsOfUser(db, user).includes('STOCK_ADJUST_APPROVE')) throw new MockHttpError(403, 'AUTH_FORBIDDEN', 'Chỉ quản lý được hủy lịch')
        if (db.read('inventoryChecks').some((c) => c.scheduleId === check.id && c.status !== 'CANCELLED')) throw new MockHttpError(409, 'STK_SCHEDULE_USED', 'Lịch đang có phiếu kiểm kê')
      } else {
        assertAssignedInventoryStaff(check, user?.id)
        check.cancelReason = parseBody(cancelSchema, body).reason
        unlockBatches(db, check.id)
        const schedule = db.read('inventoryChecks').find((item) => item.id === check.scheduleId)
        if (schedule) schedule.status = 'SCHEDULED'
      }
      check.status = 'CANCELLED'
      db.touch('inventoryChecks')
      return ok(check, check.recordType === 'SCHEDULE' ? 'Đã hủy lịch kiểm kê' : 'Đã hủy phiếu kiểm kê, các lô được mở khóa')
    },
  },
  {
    method: 'POST',
    path: '/inventory-checks/:id/approve',
    permission: 'STOCK_ADJUST_APPROVE',
    handler: ({ db, params, now, user }) => {
      const check = findCheck(db, params.id)
      assertStatus(check, ['WAITING_APPROVAL'], 'STK_CHECK_NOT_WAITING', 'Phiếu không ở trạng thái chờ duyệt')
      if (check.checkType === 'DISPLAY') {
        for (const line of check.lines) {
          if (line.differenceQty && (!line.verifiedLots || line.verifiedLots.reduce((n, lot) => n + lot.quantityChange, 0) !== line.differenceQty)) {
            throw new MockHttpError(422, 'STK_VERIFY_REQUIRED', `Cần xác minh lô cho ${line.productName} trước khi duyệt`)
          }
          for (const allocation of line.verifiedLots ?? []) {
            applyStockChange(db, { batch: findBatchById(db, allocation.batchId), change: allocation.quantityChange, location: 'DISPLAY', referenceType: 'CHECK_ADJUST', referenceId: check.id, reason: `Kiểm kê trưng bày ${check.checkCode}`, userId: user?.id, now })
          }
        }
        unlockBatches(db, check.id)
      } else {
        for (const line of check.lines) {
          if (!line.differenceQty) continue
          applyStockChange(db, {
            batch: findBatchById(db, line.batchId),
            change: line.differenceQty,
            referenceType: 'CHECK_ADJUST',
            referenceId: check.id,
            reason: `Điều chỉnh theo phiếu kiểm kho ${check.checkCode}${line.note ? `: ${line.note}` : ''}`,
            userId: user?.id,
            now,
          })
        }
        unlockBatches(db, check.id)
      }
      check.status = 'APPROVED'
      check.approvedBy = user?.id ?? null
      check.approvedByName = user?.fullName ?? null
      check.approvedAt = toIsoLocal(now)
      db.touch('inventoryChecks')
      return ok(check, 'Đã duyệt điều chỉnh tồn kho')
    },
  },
  {
    method: 'POST',
    path: '/inventory-checks/:id/reject',
    permission: 'STOCK_ADJUST_APPROVE',
    handler: ({ db, params, body, now, user }) => {
      const input = parseBody(rejectSchema, body)
      const check = findCheck(db, params.id)
      assertStatus(check, ['WAITING_APPROVAL'], 'STK_CHECK_NOT_WAITING', 'Phiếu không ở trạng thái chờ duyệt')
      check.status = 'REJECTED'
      unlockBatches(db, check.id)
      check.rejectReason = input.reason
      check.approvedBy = user?.id ?? null
      check.approvedByName = user?.fullName ?? null
      check.approvedAt = toIsoLocal(now)
      db.touch('inventoryChecks')
      return ok(check, 'Đã từ chối phiếu kiểm kho')
    },
  },
]
