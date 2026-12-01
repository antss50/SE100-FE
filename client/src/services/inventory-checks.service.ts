import { apiRequest } from '../lib/api-client'
import type { ApiSuccessResponse, PaginatedData } from '../types/api'
import type {
  GetInventoryChecksParams,
  InventoryCheck,
  InventoryCheckAssignee,
  InventoryCheckCountInput,
  InventoryCheckCreateInput,
  InventoryCheckDetail,
} from '../types/inventory'
import { toQueryString } from './query'

const json = (body: unknown) => JSON.stringify(body)

export const inventoryChecksService = {
  /** Danh sách nhân viên kho (INVENTORY_STAFF) đang hoạt động để Manager phân công kiểm kê. */
  assignees(): Promise<ApiSuccessResponse<InventoryCheckAssignee[]>> {
    return apiRequest<InventoryCheckAssignee[]>('/inventory-checks/assignees', { method: 'GET' })
  },
  /** STK-04, STK-05: GET /inventory-checks */
  list(params: GetInventoryChecksParams = {}): Promise<ApiSuccessResponse<PaginatedData<InventoryCheck>>> {
    return apiRequest<PaginatedData<InventoryCheck>>(`/inventory-checks${toQueryString(params)}`, { method: 'GET' })
  },
  /** STK-04, STK-05: GET /inventory-checks/{id} */
  get(id: number | string): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}`, { method: 'GET' })
  },
  history(scheduleId: number | string): Promise<ApiSuccessResponse<InventoryCheck[]>> {
    return apiRequest<InventoryCheck[]>(`/inventory-checks/${scheduleId}/history`, { method: 'GET' })
  },
  /** Quản lý tạo lịch, chưa chụp tồn hoặc khóa lô. */
  create(input: InventoryCheckCreateInput): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>('/inventory-checks', { method: 'POST', body: json(input) })
  },
  update(id: number, input: InventoryCheckCreateInput): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}`, { method: 'PUT', body: json(input) })
  },
  /** Nhân viên được phân công tạo phiếu từ lịch và bắt đầu kiểm. */
  start(scheduleId: number): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${scheduleId}/start`, { method: 'POST' })
  },
  /** STK-04: PUT /inventory-checks/{id}/counts (lưu nháp số đếm) */
  saveCounts(id: number, input: InventoryCheckCountInput): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/counts`, { method: 'PUT', body: json(input) })
  },
  /** STK-04: POST /inventory-checks/{id}/submit (gửi duyệt; không chênh lệch thì tự hoàn tất) */
  submit(id: number, input: InventoryCheckCountInput): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/submit`, { method: 'POST', body: json(input) })
  },
  /** STK-04: POST /inventory-checks/{id}/cancel */
  cancel(id: number, reason?: string): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/cancel`, { method: 'POST', body: reason ? json({ reason }) : undefined })
  },
  /** STK-05: POST /inventory-checks/{id}/approve */
  approve(id: number): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/approve`, { method: 'POST' })
  },
  verifyLots(id: number, lines: { lineId: number; lots: { batchId: number; quantityChange: number }[] }[]): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/verify-lots`, { method: 'PUT', body: json({ lines }) })
  },
  /** STK-05: POST /inventory-checks/{id}/reject */
  reject(id: number, reason: string): Promise<ApiSuccessResponse<InventoryCheckDetail>> {
    return apiRequest<InventoryCheckDetail>(`/inventory-checks/${id}/reject`, { method: 'POST', body: json({ reason }) })
  },
}
