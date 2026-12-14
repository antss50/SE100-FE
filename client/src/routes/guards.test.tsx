import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '../app/store'
import { freshDb, loginAs } from '../test/api-helpers'
import { RequireAuth } from './guards'
import { visibleNavGroups } from './nav-config'

function SidebarProbe() {
  const permissions = useAuthStore((state) => state.user?.permissions ?? [])
  return <nav>{visibleNavGroups(permissions).flatMap((group) => group.items).map((item) => <span key={item.to}>{item.label}</span>)}</nav>
}

beforeEach(freshDb)

describe('khôi phục quyền sidebar', () => {
  it('lấy lại quyền điều chuyển khi phiên lưu còn danh sách quyền cũ', async () => {
    await loginAs('inventory01')
    const user = useAuthStore.getState().user!
    useAuthStore.getState().updateUser({ permissions: user.permissions.filter((code) => !code.startsWith('STOCK_TRANSFER_')) })
    expect(useAuthStore.getState().user?.permissions).not.toContain('STOCK_TRANSFER_VIEW')

    render(<MemoryRouter><RequireAuth><SidebarProbe /></RequireAuth></MemoryRouter>)

    expect(await screen.findByText('Điều chuyển kho & kệ')).toBeTruthy()
    expect(useAuthStore.getState().user?.permissions).toContain('STOCK_TRANSFER_VIEW')
  })
})
