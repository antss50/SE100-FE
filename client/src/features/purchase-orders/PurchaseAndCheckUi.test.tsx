import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '../../app/store'
import { defaultPermissionsForRoles } from '../../domain/permissions'
import { CheckCountingForm } from '../inventory-checks/CheckCountingForm'
import { InventoryCheckDetailPage } from '../inventory-checks/InventoryCheckDetailPage'
import { PurchaseOrderDetailPage } from './PurchaseOrderDetailPage'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import { purchaseOrdersService } from '../../services/purchase-orders.service'
import { stockService } from '../../services/stock.service'

const wrap = (ui: React.ReactNode, initialEntry = '/') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  )
}

describe('PurchaseOrderDetailPage gộp cột Sản phẩm & SKU và đếm tổng sản phẩm khác nhau', () => {
  beforeEach(() => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 4,
        employeeCode: 'NV0004',
        username: 'inventory01',
        fullName: 'NV Kho',
        email: 'kho@lumina.vn',
        roles: ['INVENTORY_STAFF'],
        permissions: defaultPermissionsForRoles(['INVENTORY_STAFF']),
      },
    })
  })

  it('hiển thị Tổng số sản phẩm khác nhau và gộp rowSpan cột Sản phẩm & SKU khi nhiều lô cùng SP', async () => {
    vi.spyOn(purchaseOrdersService, 'get').mockResolvedValueOnce({
      success: true,
      message: 'OK',
      data: {
        id: 99,
        poCode: 'PN20261124-01',
        supplierId: 1,
        supplierCode: 'NCC001',
        supplierName: 'Loreal VN',
        totalAmount: 1_000_000,
        status: 'COMPLETED',
        createdBy: 4,
        createdByName: 'NV Kho',
        createdAt: '2026-11-24T10:00:00+07:00',
        confirmedAt: '2026-11-24T10:05:00+07:00',
        lineCount: 2,
        productCount: 1,
        totalQuantity: 10,
        lines: [
          {
            id: 1,
            productId: 5,
            sku: 'SKU-ROM-JLT06',
            productName: 'Son Tint Romand',
            lotCode: 'LOT-A',
            expDate: '2028-01-01',
            quantity: 4,
            unitCost: 100_000,
            lineTotal: 400_000,
          },
          {
            id: 2,
            productId: 5,
            sku: 'SKU-ROM-JLT06',
            productName: 'Son Tint Romand',
            lotCode: 'LOT-B',
            expDate: '2028-06-01',
            quantity: 6,
            unitCost: 100_000,
            lineTotal: 600_000,
          },
        ],
      },
    })

    wrap(
      <Routes>
        <Route path="/purchase-orders/:purchaseOrderId" element={<PurchaseOrderDetailPage />} />
      </Routes>,
      '/purchase-orders/99'
    )

    expect(await screen.findByText('Son Tint Romand')).toBeDefined()
    expect(screen.getByText('Tổng số sản phẩm')).toBeDefined()
    expect(screen.getByText('2 lô')).toBeDefined()
    const mergedCell = screen.getByText('Son Tint Romand').closest('td')
    expect(mergedCell?.getAttribute('rowspan')).toBe('2')
  })
})

describe('CheckCountingForm', () => {
  it('đổi cột Giải trình thành Ghi chú tùy chọn và nút Gửi duyệt thành Hoàn tất kiểm kê', () => {
    wrap(
      <CheckCountingForm
        check={{
          id: 1,
          checkCode: 'CHK20261124-01',
          checkType: 'WAREHOUSE',
          scheduledAt: '2026-11-24T15:00:00+07:00',
          assignedTo: 4,
          assignedToName: 'Lê Vũ Hoàng An',
          status: 'IN_PROGRESS',
          snapshotAt: '2026-11-24T15:00:00+07:00',
          createdBy: 2,
          createdByName: 'Trần Lê Ngọc Mai',
          lineCount: 1,
          differenceLineCount: 0,
          totalDifference: 0,
          lines: [
            {
              id: 10,
              batchId: 15,
              productId: 3,
              sku: 'SKU-ANE-UV60',
              productName: 'Sữa Chống Nắng Anessa',
              lotCode: 'LOT-ANE-2501',
              expDate: '2027-06-01',
              snapshotQty: 30,
              countedQty: null,
              differenceQty: null,
              note: null,
            },
          ],
        }}
      />
    )

    expect(screen.getByText('Ghi chú')).toBeDefined()
    expect(screen.getByPlaceholderText('Ghi chú (tùy chọn)')).toBeDefined()
    expect(screen.getByRole('button', { name: /Hoàn tất kiểm kê/i })).toBeDefined()
    expect(screen.queryByRole('button', { name: /Gửi duyệt/i })).toBeNull()
  })

  it('không hiển thị form nhập số đếm / nút Hoàn tất kiểm kê trên trang Lịch kiểm kê (SCHEDULE) đang thực hiện', async () => {
    useAuthStore.getState().setSession({
      accessToken: 't',
      refreshToken: 'r',
      user: {
        id: 4,
        employeeCode: 'NV0004',
        username: 'inventory01',
        fullName: 'Lê Vũ Hoàng An',
        email: 'kho@lumina.vn',
        roles: ['INVENTORY_STAFF'],
        permissions: defaultPermissionsForRoles(['INVENTORY_STAFF']),
      },
    })

    const getSpy = vi.spyOn(inventoryChecksService, 'get').mockResolvedValueOnce({
      success: true,
      message: 'OK',
      data: {
        id: 10,
        checkCode: 'SCH20261217-01',
        recordType: 'SCHEDULE',
        scheduleId: null,
        checkType: 'DISPLAY',
        scheduledAt: '2026-12-17T13:30:00+07:00',
        assignedTo: 4,
        assignedToName: 'Lê Vũ Hoàng An',
        status: 'IN_PROGRESS',
        snapshotAt: '2026-12-17T10:20:00+07:00',
        createdBy: 2,
        createdByName: 'Trần Lê Ngọc Mai',
        lineCount: 1,
        differenceLineCount: 0,
        totalDifference: 0,
        productIds: [3],
        lines: [],
      },
    })
    const historySpy = vi.spyOn(inventoryChecksService, 'history').mockResolvedValueOnce({
      success: true,
      message: 'OK',
      data: [
        {
          id: 11,
          checkCode: 'CHK20261217-01',
          recordType: 'CHECK',
          scheduleId: 10,
          checkType: 'DISPLAY',
          scheduledAt: '2026-12-17T13:30:00+07:00',
          assignedTo: 4,
          assignedToName: 'Lê Vũ Hoàng An',
          status: 'IN_PROGRESS',
          snapshotAt: '2026-12-17T10:22:00+07:00',
          createdBy: 4,
          createdByName: 'Lê Vũ Hoàng An',
          lineCount: 1,
          differenceLineCount: 0,
          totalDifference: 0,
        },
      ],
    })

    wrap(
      <Routes>
        <Route path="/inventory-checks/:checkId" element={<InventoryCheckDetailPage />} />
      </Routes>,
      '/inventory-checks/10'
    )

    expect(await screen.findByText('CHK20261217-01')).toBeDefined()
    expect(screen.queryByRole('button', { name: /Hoàn tất kiểm kê/i })).toBeNull()
    expect(screen.getByRole('button', { name: /Tiếp tục kiểm kê/i })).toBeDefined()

    getSpy.mockRestore()
    historySpy.mockRestore()
  })

  it('kiểm kê trưng bày có chênh lệch cho phép nhập trực tiếp SL thực tế từng lô và tự tính quantityChange', async () => {
    const batchesSpy = vi.spyOn(stockService, 'batches').mockResolvedValueOnce({
      success: true,
      message: 'OK',
      data: {
        items: [
          {
            id: 101,
            productId: 3,
            sku: 'SKU-ANE-UV60',
            productName: 'Sữa Chống Nắng Anessa Perfect UV 60ml',
            unit: 'Chai',
            isSellable: true,
            lotCode: 'LOT-ANE-2501',
            mfgDate: '2025-01-01',
            expDate: '2027-07-03',
            onHandQty: 26,
            warehouseQty: 20,
            displayQty: 6,
            blockedQty: 0,
            availableQty: 26,
            costPrice: 400_000,
            expiryStatus: 'OK',
            daysToExpiry: 200,
            fefoRank: 1,
          },
          {
            id: 102,
            productId: 3,
            sku: 'SKU-ANE-UV60',
            productName: 'Sữa Chống Nắng Anessa Perfect UV 60ml',
            unit: 'Chai',
            isSellable: true,
            lotCode: 'LOT-ANE-2502',
            mfgDate: '2025-02-01',
            expDate: '2027-09-01',
            onHandQty: 30,
            warehouseQty: 20,
            displayQty: 10,
            blockedQty: 0,
            availableQty: 30,
            costPrice: 400_000,
            expiryStatus: 'OK',
            daysToExpiry: 260,
            fefoRank: 2,
          },
        ],
        page: 1,
        pageSize: 1000,
        totalItems: 2,
      },
    })
    const submitSpy = vi.spyOn(inventoryChecksService, 'submit').mockResolvedValueOnce({
      success: true,
      message: 'Đã hoàn tất kiểm kê trưng bày và điều chỉnh tồn',
      data: {} as never,
    })

    wrap(
      <CheckCountingForm
        check={{
          id: 20,
          checkCode: 'CHK20261217-01',
          recordType: 'CHECK',
          scheduleId: 10,
          checkType: 'DISPLAY',
          scheduledAt: '2026-12-17T13:30:00+07:00',
          assignedTo: 4,
          assignedToName: 'Lê Vũ Hoàng An',
          status: 'IN_PROGRESS',
          snapshotAt: '2026-12-17T10:22:00+07:00',
          createdBy: 4,
          createdByName: 'Lê Vũ Hoàng An',
          lineCount: 1,
          differenceLineCount: 0,
          totalDifference: 0,
          lines: [
            {
              id: 301,
              batchId: 0,
              productId: 3,
              sku: 'SKU-ANE-UV60',
              productName: 'Sữa Chống Nắng Anessa Perfect UV 60ml',
              lotCode: '',
              expDate: '',
              snapshotQty: 16,
              countedQty: null,
              differenceQty: null,
              note: null,
            },
          ],
        }}
      />
    )

    // Nhập SL thực tế 15 (chênh lệch -1)
    fireEvent.change(screen.getByLabelText('Số đếm thực tế sản phẩm SKU-ANE-UV60'), {
      target: { value: '15' },
    })

    // Hai lô hiển thị sẵn SL hệ thống (6 và 10); nút Hoàn tất chưa mở vì 6 + 10 = 16 != 15
    const lot1Input = (await screen.findByLabelText('SL thực tế trên kệ lô LOT-ANE-2501')) as HTMLInputElement
    const lot2Input = screen.getByLabelText('SL thực tế trên kệ lô LOT-ANE-2502') as HTMLInputElement
    expect(lot1Input.value).toBe('6')
    expect(lot2Input.value).toBe('10')
    expect(screen.getByRole('button', { name: /Hoàn tất kiểm kê/i })).toBeDisabled()

    // Sửa lô 1 từ 6 -> 5 (tổng 5 + 10 = 15 khớp) -> nút Hoàn tất được mở
    fireEvent.change(lot1Input, { target: { value: '5' } })
    expect(screen.getByText('Đã khớp (15/15)')).toBeDefined()
    const completeBtn = screen.getByRole('button', { name: /Hoàn tất kiểm kê/i })
    expect(completeBtn).not.toBeDisabled()

    // Bấm Hoàn tất kiểm kê -> xác nhận dialog -> gửi verifiedLots với quantityChange = -1
    fireEvent.click(completeBtn)
    const confirmButtons = screen.getAllByRole('button', { name: 'Hoàn tất kiểm kê' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(20, {
        lines: [
          {
            lineId: 301,
            countedQty: 15,
            note: '',
            verifiedLots: [{ batchId: 101, quantityChange: -1 }],
          },
        ],
      })
    })

    batchesSpy.mockRestore()
    submitSpy.mockRestore()
  })
})
