import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roundVnd1000 } from '../../utils/format'
import type { OrderQuote } from '../../types/pos'
import { ordersService } from '../../services/orders.service'
import { CartPanel } from './components/CartPanel'
import { PaymentPanel } from './components/PaymentPanel'
import { usePosStore } from './pos-store'

describe('Quy tắc làm tròn tiền mặt (roundVnd1000)', () => {
  it('làm tròn xuống 0đ khi phần dư < 500đ', () => {
    expect(roundVnd1000(0)).toBe(0)
    expect(roundVnd1000(200)).toBe(0)
    expect(roundVnd1000(499)).toBe(0)
    expect(roundVnd1000(12_400)).toBe(12_000)
    expect(roundVnd1000(12_499)).toBe(12_000)
    expect(roundVnd1000(250_100)).toBe(250_000)
  })

  it('làm tròn lên 1.000đ khi phần dư >= 500đ', () => {
    expect(roundVnd1000(500)).toBe(1_000)
    expect(roundVnd1000(501)).toBe(1_000)
    expect(roundVnd1000(999)).toBe(1_000)
    expect(roundVnd1000(12_500)).toBe(13_000)
    expect(roundVnd1000(12_750)).toBe(13_000)
    expect(roundVnd1000(250_500)).toBe(251_000)
    expect(roundVnd1000(250_850)).toBe(251_000)
  })
})

describe('Focus sản phẩm khi chọn (pos-store selectedProductId)', () => {
  beforeEach(() => {
    usePosStore.getState().reset()
  })

  it('tự động set selectedProductId khi thêm sản phẩm vào giỏ', () => {
    expect(usePosStore.getState().selectedProductId).toBeNull()
    usePosStore.getState().addProduct(101, 'Serum ANR 50ml')
    expect(usePosStore.getState().selectedProductId).toBe(101)
  })

  it('đẩy sản phẩm chọn sau lên đầu danh sách trong giỏ hàng', () => {
    usePosStore.getState().addProduct(101, 'Serum ANR 50ml')
    usePosStore.getState().addProduct(102, 'Kem chống nắng')
    usePosStore.getState().addProduct(103, 'Son môi YSL')

    // Sản phẩm chọn sau cùng (103) phải ở đầu danh sách
    let items = usePosStore.getState().items
    expect(items.map((i) => i.productId)).toEqual([103, 102, 101])

    // Chọn lại sản phẩm 101 (đã có trong giỏ) -> được tăng số lượng và đẩy lên đầu danh sách
    usePosStore.getState().addProduct(101, 'Serum ANR 50ml')
    items = usePosStore.getState().items
    expect(items.map((i) => i.productId)).toEqual([101, 103, 102])
    expect(items[0].quantity).toBe(2)
  })

  it('cho phép set và reset selectedProductId khi chọn hoặc xóa sản phẩm', () => {
    usePosStore.getState().addProduct(101, 'Serum ANR 50ml')
    usePosStore.getState().addProduct(102, 'Kem chống nắng')
    expect(usePosStore.getState().selectedProductId).toBe(102)

    usePosStore.getState().setSelectedProductId(101)
    expect(usePosStore.getState().selectedProductId).toBe(101)

    usePosStore.getState().removeProduct(101)
    expect(usePosStore.getState().selectedProductId).toBeNull()
  })
})

describe('Vị trí lấy hàng trên từng dòng giỏ POS', () => {
  it('hiện công tắc ngay khi thêm sản phẩm, mặc định lấy kệ và cảnh báo khi kệ thiếu', async () => {
    const lots = vi.spyOn(ordersService, 'posLots').mockResolvedValue({ success: true, data: [{ batchId: 1, lotCode: 'L1', expDate: '2027-01-01', sellableQty: 7, warehouseQty: 5, displayQty: 2, nearExpiry: false }] })
    const scrollIntoView = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
    usePosStore.getState().reset()
    usePosStore.getState().addProduct(101, 'Serum thử', 3)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    try {
      render(<QueryClientProvider client={client}><CartPanel quote={undefined} disabled={false} /></QueryClientProvider>)
      const toggle = screen.getByRole('switch', { name: /Lấy hàng trên kệ: Serum thử/ })
      expect(toggle.getAttribute('aria-checked')).toBe('true')
      await waitFor(() => expect(toggle.hasAttribute('disabled')).toBe(false))
      expect(screen.queryByText(/Trong kho: 5 · Trưng bày: 2/)).toBeNull()
      expect(screen.getByRole('alert').textContent).toContain('Không đủ hàng trên kệ')
      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-checked')).toBe('false')
      expect(usePosStore.getState().items[0].takeFromDisplay).toBe(false)
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      lots.mockRestore()
      Element.prototype.scrollIntoView = scrollIntoView
    }
  })
})

describe('PaymentPanel: Sticky thanh toán và làm tròn', () => {
  beforeEach(() => {
    usePosStore.getState().reset()
  })

  const mockQuote: OrderQuote = {
    lines: [{
      key: '1-0', productId: 1, sku: 'SKU-1', productName: 'Sản phẩm thử', quantity: 1,
      warehouseQty: 1, displayQty: 0, unitPrice: 500_000, lineType: 'NORMAL',
      linePromotionId: null, linePromotionName: null, promoGroupNo: null,
      lineDiscount: 0, tierDiscount: 0, orderDiscount: 74_550, pointsDiscount: 0,
      lineTotal: 425_450, taxAmount: 0, allocations: [],
    }],
    subtotalAmount: 500_000,
    lineDiscountAmount: 0,
    tierDiscountAmount: 0,
    orderPromotionId: 10,
    orderPromotionName: 'Voucher GIAM15',
    orderDiscountAmount: 74_550, // Khoản giảm giữ nguyên, chỉ tổng phải trả bằng tiền mặt được làm tròn.
    pointsUsed: 0,
    pointsDiscountAmount: 0,
    discountAmount: 74_550,
    taxAmount: 0,
    totalAmount: 425_450,
    exchangeCreditAmount: 0,
    amountDue: 425_450, // Lẻ 450đ -> làm tròn xuống 425.000đ
    messages: [],
    issues: [],
    pointsToEarn: 42,
    maxRedeemablePoints: 0,
  }

  it('hiển thị số tiền đã làm tròn khi áp mã giảm giá và stick khu vực chốt thanh toán', () => {
    usePosStore.getState().setVoucher('GIAM15')
    usePosStore.getState().setPayment('CASH')
    usePosStore.getState().setReceived('500000')

    render(
      <PaymentPanel
        quote={mockQuote}
        quoting={false}
        disabled={false}
        completing={false}
        savingDraft={false}
        onComplete={vi.fn()}
        onSaveDraft={vi.fn()}
        onReturn={vi.fn()}
      />
    )

    // Kiểm tra khu vực chốt thanh toán có class sticky bottom-0
    const stickySection = screen.getByLabelText(/Khu vực chốt thanh toán cố định/i)
    expect(stickySection).toBeDefined()
    expect(stickySection.className).toContain('sticky')
    expect(stickySection.className).toContain('bottom-0')

    // Số tiền phải trả sau làm tròn (425.450đ dư 450 < 500 => 425.000đ)
    expect(screen.getByText('425.000 đ')).toBeDefined()
    expect(screen.getByText('Tiền mặt · làm tròn đến 1.000 đ')).toBeDefined()
    expect(screen.getByText('Tổng tiền hàng').parentElement?.textContent).toContain('425.450 đ')
    expect(screen.getByText('Giá niêm yết').parentElement?.textContent).toContain('500.000 đ')

    // Tiền khách đưa 500.000đ -> Tiền thừa trả khách: 75.000đ
    expect(screen.getByText(/Tiền thừa trả khách: 75.000 đ/i)).toBeDefined()
  })

  it('đổi sang chuyển khoản thì hiển thị tổng gốc, giữ nguyên tiền hàng và tiền giảm', () => {
    render(
      <PaymentPanel
        quote={mockQuote}
        quoting={false}
        disabled={false}
        completing={false}
        savingDraft={false}
        onComplete={vi.fn()}
        onSaveDraft={vi.fn()}
        onReturn={vi.fn()}
      />
    )
    expect(screen.getByText('425.000 đ')).toBeDefined()
    fireEvent.click(screen.getByRole('radio', { name: 'Chuyển khoản' }))
    expect(screen.getAllByText('425.450 đ')).toHaveLength(2)
    expect(screen.getByText('Chuyển khoản · không làm tròn')).toBeDefined()
    expect(screen.getByText('500.000 đ')).toBeDefined()
    expect(screen.getAllByText(/74.550 đ/).length).toBeGreaterThan(0)
  })
})
