import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '../../../app/store'
import { customersService } from '../../../services/customers.service'
import { usePosStore } from '../pos-store'
import { CustomerPanel } from './CustomerPanel'

describe('CustomerPanel: tìm khách hàng theo số điện thoại', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    usePosStore.getState().reset()
    useAuthStore.setState({ user: { permissions: ['CUSTOMER_VIEW', 'CUSTOMER_EDIT'] } as never })
  })

  it('báo lỗi ngay khi nhấn Enter với số sai định dạng và không tìm khách', async () => {
    const findByPhone = vi.spyOn(customersService, 'findByPhone').mockResolvedValue(null)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <CustomerPanel phoneRef={createRef<HTMLInputElement>()} disabled={false} />
      </QueryClientProvider>
    )

    const phone = screen.getByRole('combobox', { name: /Tìm khách hàng/ })
    await userEvent.type(phone, '12345{enter}')

    expect(screen.getByRole('alert').textContent).toBe('Số điện thoại không hợp lệ (10–11 số)')
    expect(phone.getAttribute('aria-invalid')).toBe('true')
    expect(findByPhone).not.toHaveBeenCalled()
    expect(screen.queryByText('Tạo khách hàng nhanh')).toBeNull()

    await userEvent.clear(phone)
    await userEvent.type(phone, '0918234567{enter}')

    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(findByPhone).toHaveBeenCalledWith('0918234567'))
    const dialog = await screen.findByRole('dialog', { name: 'Tạo khách hàng nhanh' })
    expect(dialog.parentElement?.parentElement).toBe(document.body)
  })
})
