import { Banknote, CreditCard, FileClock, Landmark, Printer, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useCan } from '../../../app/usePermission'
import { Button } from '../../../components/ui'
import { PAYMENT_METHOD_LABELS, type OrderQuote, type PaymentMethod } from '../../../types/pos'
import { formatCurrency, settlementAmount } from '../../../utils/format'
import { usePosStore } from '../pos-store'

const METHOD_ICONS: Record<PaymentMethod, typeof Banknote> = { CASH: Banknote, BANK_TRANSFER: Landmark, CARD: CreditCard }

interface PaymentPanelProps {
  quote: OrderQuote | undefined
  quoting: boolean
  disabled: boolean
  completing: boolean
  savingDraft: boolean
  onComplete: () => void
  onSaveDraft: () => void
  onReturn: () => void
}

/**
 * POS-03: tổng tiền, voucher, phương thức thanh toán (1 phương thức/đơn, luật 38),
 * chặn hoàn tất khi tiền mặt thiếu (luật 39).
 * - Chỉ làm tròn tiền phải trả khi thanh toán tiền mặt.
 * - Cố định phương thức thanh toán, tổng tiền và tiền khách đưa / thiếu / thừa khi cuộn trang.
 */
export function PaymentPanel({ quote, quoting, disabled, completing, savingDraft, onComplete, onSaveDraft, onReturn }: PaymentPanelProps) {
  const canVoucher = useCan('PROMOTION_APPLY_VOUCHER')
  const itemCount = usePosStore((s) => s.items.length)
  const voucherCode = usePosStore((s) => s.voucherCode)
  const setVoucher = usePosStore((s) => s.setVoucher)
  const method = usePosStore((s) => s.paymentMethod)
  const setPayment = usePosStore((s) => s.setPayment)
  const received = usePosStore((s) => s.amountReceived)
  const setReceived = usePosStore((s) => s.setReceived)
  const exchangeReturnId = usePosStore((s) => s.exchangeReturnId)
  const [voucherInput, setVoucherInput] = useState(voucherCode)

  const rawDue = quote?.amountDue ?? 0
  const due = settlementAmount(rawDue, method)
  const roundingAdjustment = due - rawDue
  const goodsTotal = quote?.lines.reduce((sum, line) => sum + line.lineTotal, 0) ?? 0
  const displayOrderDiscount = quote?.orderDiscountAmount ?? 0

  const receivedNumber = Number(received) || 0
  const cashShort = method === 'CASH' && receivedNumber < due
  const hasIssues = (quote?.issues.length ?? 0) > 0
  const canComplete = !disabled && itemCount > 0 && Boolean(quote) && !quoting && !hasIssues && !cashShort && due >= 0
  const tier1 = [...new Set((quote?.lines ?? []).map((l) => l.linePromotionName).filter((n): n is string => Boolean(n)))]

  const row = (label: string, value: number, tone?: 'discount') => (
    <div className="flex justify-between text-sm">
      <span className="text-muted">{label}</span>
      <span className={tone === 'discount' && value > 0 ? 'font-semibold text-success' : 'font-semibold text-ink'}>
        {tone === 'discount' && value > 0 ? '−' : ''}
        {formatCurrency(value)}
      </span>
    </div>
  )

  return (
    <section className="relative space-y-4 rounded-2xl border border-line bg-white p-4" aria-label="Thanh toán">
      {/* Ô nhập mã giảm giá / voucher */}
      {canVoucher && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setVoucher(voucherInput.trim().toUpperCase())
          }}
        >
          <label className="flex-1">
            <span className="sr-only">Mã voucher</span>
            <input
              value={voucherInput}
              disabled={disabled}
              onChange={(e) => setVoucherInput(e.target.value)}
              placeholder="Mã voucher"
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm uppercase outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
            />
          </label>
          <Button type="submit" variant="secondary" size="sm" disabled={disabled}>
            Áp mã
          </Button>
        </form>
      )}

      {/* Thông tin khuyến mãi 4 tầng */}
      <div className="rounded-xl bg-accent-soft/60 p-3 text-xs" aria-label="Khuyến mãi đang áp dụng">
        <p className="mb-1.5 font-bold text-accent">Khuyến mãi 4 tầng</p>
        <ul className="space-y-1 text-ink-soft">
          <li>T1 · {tier1.length ? tier1.join('; ') : 'Chưa có khuyến mãi dòng hàng'}</li>
          <li>T2 · Hạng thẻ: {quote && quote.tierDiscountAmount > 0 ? `−${formatCurrency(quote.tierDiscountAmount)}` : 'không có'}</li>
          <li>
            T3 ·{' '}
            {quote?.orderPromotionName
              ? `${quote.orderPromotionName}: −${formatCurrency(displayOrderDiscount)}`
              : 'Chưa đạt khuyến mãi đơn hàng'}
          </li>
          <li>T4 · Điểm: {quote && quote.pointsUsed > 0 ? `−${formatCurrency(quote.pointsDiscountAmount)}` : 'không dùng'}</li>
        </ul>
        {quote?.messages.map((m) => (
          <p key={m} className="mt-1.5 font-medium text-warning">
            {m}
          </p>
        ))}
        {quote?.issues.map((i) => (
          <p key={i.message} className="mt-1.5 font-semibold text-danger">
            {i.message}
          </p>
        ))}
      </div>

      {/* Chi tiết tính tiền */}
      <div className="space-y-1.5">
        {row('Giá niêm yết', quote?.subtotalAmount ?? 0)}
        {row('Giảm khuyến mãi dòng hàng', quote?.lineDiscountAmount ?? 0, 'discount')}
        {row('Giảm hạng thẻ', quote?.tierDiscountAmount ?? 0, 'discount')}
        {row('Giảm hóa đơn', displayOrderDiscount, 'discount')}
        {row('Dùng điểm thành viên', quote?.pointsDiscountAmount ?? 0, 'discount')}
        <div className="border-t border-line pt-2">{row('Tổng tiền hàng', goodsTotal)}</div>
        {exchangeReturnId !== null && row('Trừ giá trị hàng đổi', quote?.exchangeCreditAmount ?? 0, 'discount')}
        {roundingAdjustment !== 0 && row('Điều chỉnh làm tròn tiền mặt', roundingAdjustment)}
        <p className="text-xs text-muted">Đã gồm VAT {formatCurrency(quote?.taxAmount ?? 0)}</p>
      </div>

      {/* VÙNG CỐ ĐỊNH KHI CUỘN (GÓC DƯỚI PHẢI):
          - Phương thức thanh toán
          - Tổng tiền phải trả
          - Tiền khách đưa / Số tiền còn thiếu/thừa (đối với tiền mặt)
          - Nút hoàn tất hóa đơn & thao tác phụ
      */}
      <div
        className="sticky bottom-0 z-20 -mx-4 -mb-4 mt-2 space-y-3 rounded-b-2xl border-t border-line bg-white/98 p-4 shadow-[0_-8px_20px_rgba(0,0,0,0.08)] backdrop-blur-xs"
        aria-label="Khu vực chốt thanh toán cố định"
      >
        <div role="radiogroup" aria-label="Phương thức thanh toán" className="grid grid-cols-3 gap-2">
          {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => {
            const Icon = METHOD_ICONS[m]
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === m}
                disabled={disabled}
                onClick={() => setPayment(m)}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold cursor-pointer transition ${
                  method === m ? 'border-accent bg-accent text-white shadow-2xs' : 'border-line bg-white text-ink-soft hover:bg-card'
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            )
          })}
        </div>

        <div className="rounded-xl bg-accent-soft p-3.5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Tổng tiền phải trả</p>
          <p className="mt-0.5 text-2xl sm:text-3xl font-extrabold text-accent" aria-live="polite">
            {formatCurrency(due)}
          </p>
          <p className="mt-0.5 text-xs text-accent">
            {method === 'CASH' ? 'Tiền mặt · làm tròn đến 1.000 đ' : `${PAYMENT_METHOD_LABELS[method]} · không làm tròn`}
          </p>
          {quote && quote.pointsToEarn > 0 && (
            <p className="mt-0.5 text-xs text-muted">Tích {quote.pointsToEarn} điểm khi hoàn tất</p>
          )}
        </div>

        {method === 'CASH' && (
          <div className="space-y-1.5 rounded-xl border border-line bg-card/60 p-3">
            <label className="block text-xs font-semibold text-ink-soft" htmlFor="pos-received">
              Tiền khách đưa (đ)
            </label>
            <input
              id="pos-received"
              type="text"
              inputMode="numeric"
              value={received ? received.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''}
              disabled={disabled}
              onChange={(e) => setReceived(e.target.value.replace(/\D/g, ''))}
              placeholder="0"
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
            />
            <p aria-live="polite" className={`text-xs font-semibold ${cashShort ? 'text-danger' : 'text-success'}`}>
              {cashShort
                ? `Khách đưa thiếu ${formatCurrency(due - receivedNumber)}, chưa thể hoàn tất`
                : `Tiền thừa trả khách: ${formatCurrency(receivedNumber - due)}`}
            </p>
          </div>
        )}

        <Button
          className="w-full"
          icon={<Printer className="size-4" aria-hidden="true" />}
          disabled={!canComplete}
          loading={completing}
          onClick={onComplete}
        >
          {method === 'BANK_TRANSFER' ? 'Tạo QR chờ thanh toán' : 'In hóa đơn và hoàn tất'}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            icon={<FileClock className="size-4" aria-hidden="true" />}
            disabled={disabled || itemCount === 0}
            loading={savingDraft}
            onClick={onSaveDraft}
          >
            Lưu đơn nháp
          </Button>
          <Button variant="secondary" icon={<Undo2 className="size-4" aria-hidden="true" />} onClick={onReturn}>
            Đổi trả
          </Button>
        </div>
      </div>
    </section>
  )
}
