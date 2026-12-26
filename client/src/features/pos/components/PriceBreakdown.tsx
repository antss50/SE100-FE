import type { OrderQuote } from '../../../types/pos'
import { formatCurrency } from '../../../utils/format'

interface PriceBreakdownProps {
  id: string
  open: boolean
  quote: OrderQuote | undefined
  isExchange: boolean
  roundingAdjustment: number
  /** Ghi chú cách làm tròn theo phương thức thanh toán. */
  roundingNote: string
}

/** Các bước từ giá niêm yết tới tiền hàng theo 4 tầng ưu đãi; tầng không có ưu đãi thì ẩn.
 * Nổi phía trên khối tổng tiền để không đẩy giỏ hàng và nút hoàn tất. */
export function PriceBreakdown({ id, open, quote, isExchange, roundingAdjustment, roundingNote }: PriceBreakdownProps) {
  const goodsTotal = quote?.lines.reduce((sum, line) => sum + line.lineTotal, 0) ?? 0
  const linePromotions = [...new Set((quote?.lines ?? []).map((l) => l.linePromotionName).filter(Boolean))].join(', ')
  const discounts = [
    { label: 'Khuyến mãi sản phẩm', detail: linePromotions, value: quote?.lineDiscountAmount ?? 0 },
    { label: 'Ưu đãi hạng thẻ', detail: '', value: quote?.tierDiscountAmount ?? 0 },
    { label: 'Khuyến mãi đơn hàng', detail: quote?.orderPromotionName ?? '', value: quote?.orderDiscountAmount ?? 0 },
    { label: 'Dùng điểm', detail: '', value: quote?.pointsDiscountAmount ?? 0 },
  ].filter((d) => d.value > 0)

  return (
    <div id={id} hidden={!open} className="absolute inset-x-3 bottom-full mb-1.5 rounded-xl border border-line bg-white p-3 text-xs shadow-xl">
      <dl className="space-y-1.5 tabular-nums">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Giá niêm yết</dt>
          <dd className="font-semibold text-ink">{formatCurrency(quote?.subtotalAmount ?? 0)}</dd>
        </div>
        {discounts.map((d) => (
          <div key={d.label} className="flex justify-between gap-3">
            <dt className="min-w-0 text-muted">
              {d.label}
              {d.detail && <span className="block text-success">{d.detail}</span>}
            </dt>
            <dd className="shrink-0 font-semibold text-success">−{formatCurrency(d.value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-line pt-1.5">
          <dt className="text-muted">Tổng tiền hàng</dt>
          <dd className="font-semibold text-ink">{formatCurrency(goodsTotal)}</dd>
        </div>
        {isExchange && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Trừ giá trị hàng đổi</dt>
            <dd className="font-semibold text-success">−{formatCurrency(quote?.exchangeCreditAmount ?? 0)}</dd>
          </div>
        )}
        {roundingAdjustment !== 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Làm tròn tiền mặt</dt>
            <dd className="font-semibold text-ink">{formatCurrency(roundingAdjustment)}</dd>
          </div>
        )}
      </dl>
      <p className="mt-1.5 text-muted">{roundingNote}</p>
      <p className="text-muted">Đã gồm VAT {formatCurrency(quote?.taxAmount ?? 0)}</p>
    </div>
  )
}
