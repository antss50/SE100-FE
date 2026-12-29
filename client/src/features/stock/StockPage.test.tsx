import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { stockService } from '../../services/stock.service'
import type { StockBatchItem } from '../../types/stock'
import { StockPage } from './StockPage'

afterEach(() => vi.restoreAllMocks())

const lot = (productId: number, lotCode: string, expDate: string): StockBatchItem => ({
  id: Number(expDate.replaceAll('-', '')) * 100 + productId,
  productId,
  sku: `SKU-${productId}`,
  productName: `Sản phẩm ${productId}`,
  barcode: null,
  unit: 'chai',
  isSellable: true,
  lotCode,
  mfgDate: null,
  expDate,
  daysToExpiry: 100,
  expiryStatus: 'OK',
  availableQty: 1,
  warehouseQty: 1,
  displayQty: 0,
  fefoRank: 1,
})

it('phân trang theo sản phẩm, không tách lô của một sản phẩm sang trang khác (D54)', async () => {
  // 12 sản phẩm; sản phẩm 1 có thêm một lô hạn xa nhất nên đứng cuối danh sách FEFO.
  const lots = Array.from({ length: 12 }, (_, i) => lot(i + 1, `LOT-${i + 1}-A`, `2030-01-${String(i + 1).padStart(2, '0')}`))
  lots.push(lot(1, 'LOT-1-B', '2031-12-31'))
  vi.spyOn(stockService, 'batches').mockImplementation(async ({ page = 1 } = {}) => {
    // Máy chủ trả tối đa 7 lô mỗi lần: màn hình phải đọc đủ mọi trang.
    const items = lots.slice((page - 1) * 7, page * 7)
    return { success: true, data: { items, page, pageSize: 7, totalItems: lots.length } }
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <StockPage />
      </MemoryRouter>
    </QueryClientProvider>
  )

  await screen.findByText('LOT-1-A')
  const codes = () => screen.getAllByText(/^LOT-\d+-[AB]$/).map((el) => el.textContent)
  expect(codes()).toEqual(['LOT-1-A', 'LOT-1-B', ...Array.from({ length: 9 }, (_, i) => `LOT-${i + 2}-A`)])
  expect(screen.getByText(/Hiển thị 1–10 trong 12 sản phẩm \(13 lô\)/)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(codes()).toEqual(['LOT-11-A', 'LOT-12-A'])
})
