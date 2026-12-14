import { apiRequest } from '../lib/api-client'
import type { ApiSuccessResponse, PaginatedData } from '../types/api'
import type { StockTransfer, StockTransferCreateInput, TransferDirection } from '../types/stock'
import { toQueryString } from './query'

export const transfersService = {
  list(params: { keyword?: string; direction?: TransferDirection | 'ALL'; page?: number; pageSize?: number } = {}): Promise<ApiSuccessResponse<PaginatedData<StockTransfer>>> {
    return apiRequest(`/stock/transfers${toQueryString(params)}`, { method: 'GET' })
  },
  get(id: number | string): Promise<ApiSuccessResponse<StockTransfer>> {
    return apiRequest(`/stock/transfers/${id}`, { method: 'GET' })
  },
  create(input: StockTransferCreateInput): Promise<ApiSuccessResponse<StockTransfer>> {
    return apiRequest('/stock/transfers', { method: 'POST', body: JSON.stringify(input) })
  },
}
