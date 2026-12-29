import { apiRequest } from '../lib/api-client'
import type { ApiSuccessResponse, PaginatedData } from '../types/api'
import type {
  FefoLookupResult,
  GetStockBatchesParams,
  StockBatchDetail,
  StockBatchItem,
  StockSummary,
} from '../types/stock'
import { toQueryString } from './query'

export const stockService = {
  /** STK-02, STK-03: GET /stock/batches (thu ngân chỉ nhận tồn khả dụng) */
  batches(params: GetStockBatchesParams = {}): Promise<ApiSuccessResponse<PaginatedData<StockBatchItem>>> {
    return apiRequest<PaginatedData<StockBatchItem>>(`/stock/batches${toQueryString(params)}`, { method: 'GET' })
  },
  /** Mọi lô khớp bộ lọc: đọc lần lượt các trang 1000 lô (giới hạn pageSize của backend) để màn hình gom lô theo sản phẩm. */
  async allBatches(params: Omit<GetStockBatchesParams, 'page' | 'pageSize'> = {}): Promise<StockBatchItem[]> {
    const items: StockBatchItem[] = []
    for (let page = 1; ; page++) {
      const { data } = await stockService.batches({ ...params, page, pageSize: 1000 })
      items.push(...data.items)
      if (data.items.length === 0 || items.length >= data.totalItems) return items
    }
  },
  /** STK-02: GET /stock/summary */
  summary(): Promise<ApiSuccessResponse<StockSummary>> {
    return apiRequest<StockSummary>('/stock/summary', { method: 'GET' })
  },
  /** STK-02: GET /stock/fefo?code= (quét barcode/SKU, trả các lô theo FEFO) */
  fefo(code: string): Promise<ApiSuccessResponse<FefoLookupResult>> {
    return apiRequest<FefoLookupResult>(`/stock/fefo${toQueryString({ code })}`, { method: 'GET' })
  },
  /** STK-02: GET /stock/batches/{id} (chi tiết lô và thẻ kho) */
  batch(id: number | string): Promise<ApiSuccessResponse<StockBatchDetail>> {
    return apiRequest<StockBatchDetail>(`/stock/batches/${id}`, { method: 'GET' })
  },
}
