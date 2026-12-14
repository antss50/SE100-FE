import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shiftsService } from '../../services/shifts.service'
import type { OrderListItem, ReturnListItem, ShiftDetail } from '../../types/pos'
import { ShiftDetailPage } from './ShiftDetailPage'

vi.mock('../../app/usePermission', () => ({ useCan: () => false }))

const order = (id: number, day: string): OrderListItem => ({
  id,
  orderCode: `HD-${id}`,
  createdAt: `${day}T10:00:00+07:00`,
  completedAt: `${day}T10:30:00+07:00`,
  customerName: `Khách ${id}`,
  customerPhone: `090000000${id}`,
  paymentMethod: 'CASH',
  totalAmount: 100_000,
  status: 'COMPLETED',
} as OrderListItem)

const ret = (id: number, day: string): ReturnListItem => ({
  id,
  returnCode: `RET-${id}`,
  originalOrderCode: `HD-${id}`,
  createdAt: `${day}T14:00:00+07:00`,
  returnReason: 'DEFECTIVE',
  refundMethod: 'CASH',
  totalRefundAmount: 10_000,
} as ReturnListItem)

describe('bộ lọc chứng từ trong chi tiết ca', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lọc thời gian độc lập cho giao dịch và phiếu trả', async () => {
    const detail = {
      shift: { shiftCode: 'CA-1', cashierName: 'Thu ngân', openedAt: '2026-11-29T08:00:00+07:00', openingCash: 0, status: 'OPEN' },
      summary: { cashCollected: 0, cashRefunded: 0, expectedCash: 0, cashSales: 0, transferSales: 0, cardSales: 0 },
      orders: [order(1, '2026-11-29'), order(2, '2026-11-30')],
      returns: [ret(1, '2026-11-29'), ret(2, '2026-11-30')],
    } as ShiftDetail
    vi.spyOn(shiftsService, 'detail').mockResolvedValue({ success: true, data: detail })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/shifts/1']}>
          <Routes><Route path="/shifts/:id" element={<ShiftDetailPage />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    const orders = await screen.findByRole('table', { name: 'Giao dịch trong ca' })
    const returns = screen.getByRole('table', { name: 'Phiếu trả trong ca' })
    expect(within(orders).getByText('HD-1')).toBeTruthy()
    expect(within(orders).getByText('HD-2')).toBeTruthy()

    const orderFilter = screen.getByRole('group', { name: 'Lọc thời gian giao dịch trong ca' })
    fireEvent.change(within(orderFilter).getByLabelText('Kiểu lọc thời gian'), { target: { value: 'DAY' } })
    fireEvent.change(within(orderFilter).getByLabelText('Chọn ngày'), { target: { value: '2026-11-29' } })
    expect(within(orders).getByText('HD-1')).toBeTruthy()
    expect(within(orders).queryByText('HD-2')).toBeNull()
    expect(within(returns).getByText('RET-2')).toBeTruthy()

    const returnFilter = screen.getByRole('group', { name: 'Lọc thời gian phiếu đổi trả trong ca' })
    fireEvent.change(within(returnFilter).getByLabelText('Kiểu lọc thời gian'), { target: { value: 'DAY' } })
    fireEvent.change(within(returnFilter).getByLabelText('Chọn ngày'), { target: { value: '2026-11-30' } })
    await waitFor(() => expect(within(returns).queryByText('RET-1')).toBeNull())
    expect(within(returns).getByText('RET-2')).toBeTruthy()
    expect(within(orders).getByText('HD-1')).toBeTruthy()
  })
})
