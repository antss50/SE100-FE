import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDocumentHtml, printReport } from './print-document'
import { printReceipt } from '../features/pos/receipt'

vi.mock('../features/pos/receipt', () => ({ printReceipt: vi.fn(() => true) }))

describe('in chứng từ và báo cáo', () => {
  beforeEach(() => vi.clearAllMocks())

  it('giữ dữ liệu phiếu và mã hóa mọi giá trị đưa vào HTML', () => {
    const html = buildDocumentHtml({
      title: 'Phiếu nhập hàng', code: 'PN-001',
      details: [['Nhà cung cấp', '<script>alert(1)</script>']],
      columns: ['Sản phẩm', 'SL'],
      rows: [['Kem & dưỡng', 2]],
      totals: [['Tổng', '100.000 ₫']],
    })
    expect(html).toContain('PN-001')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('Kem &amp; dưỡng')
    expect(html).toContain('100.000 ₫')
    expect(html).not.toContain('<script>')
  })

  it('in báo cáo đang xem, bỏ bộ lọc và nút điều khiển', () => {
    const panel = document.createElement('div')
    panel.innerHTML = '<section aria-label="Bộ lọc báo cáo"><input value="x"><button>Lọc</button></section><section><h2>Doanh thu</h2><table><tr><td>123.000 ₫</td></tr></table></section>'
    expect(printReport(panel, 'Doanh thu & lợi nhuận', '2026-11-01', '2026-11-30')).toBe(true)
    const html = vi.mocked(printReceipt).mock.calls[0][0]
    expect(html).toContain('123.000 ₫')
    expect(html).toContain('2026-11-01')
    expect(html).not.toContain('Bộ lọc báo cáo')
    expect(html).not.toContain('<button')
  })
})
