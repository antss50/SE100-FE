import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ordersService } from '../../services/orders.service'
import { returnsService } from '../../services/returns.service'
import { shiftsService } from '../../services/shifts.service'
import { ReturnCreatePage } from './ReturnCreatePage'
import { ReturnsListPage } from './ReturnsListPage'

vi.mock('../../app/usePermission', () => ({ useCan: () => true }))

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

describe('Điều hướng lập phiếu đổi trả', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each([0, 1])('nút lập phiếu thứ %i dùng mã hóa đơn đang tìm và tự chọn hóa đơn khớp', async (buttonIndex) => {
    vi.spyOn(shiftsService, 'getCurrentShift').mockResolvedValue({ success: true, data: { hasOpenShift: false, shift: null } } as Awaited<ReturnType<typeof shiftsService.getCurrentShift>>)
    vi.spyOn(returnsService, 'list').mockResolvedValue({ success: true, data: { items: [], page: 1, pageSize: 10, totalItems: 0 } } as Awaited<ReturnType<typeof returnsService.list>>)
    vi.spyOn(ordersService, 'list').mockResolvedValue({ success: true, data: { items: [{ id: 7, orderCode: 'HD20261201-0001' }] } } as Awaited<ReturnType<typeof ordersService.list>>)
    vi.spyOn(returnsService, 'returnable').mockImplementation(() => new Promise(() => undefined))

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/returns']}>
          <Routes>
            <Route path="/returns" element={<ReturnsListPage />} />
            <Route path="/returns/new" element={<><ReturnCreatePage /><LocationProbe /></>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    expect(await screen.findByText(/Chưa mở ca nên chưa thể lập phiếu đổi trả/)).toBeTruthy()
    await userEvent.type(screen.getByRole('textbox', { name: 'Tìm phiếu trả' }), 'HD20261201-0001')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Lập phiếu trả' })).toHaveLength(2))
    await userEvent.click(screen.getAllByRole('button', { name: 'Lập phiếu trả' })[buttonIndex])
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/returns/new?orderId=7'))
  })
})
