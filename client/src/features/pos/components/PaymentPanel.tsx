import { Banknote, ChevronDown, CreditCard, Landmark, Printer, QrCode } from 'lucide-react'
import { useId, useState } from 'react'
import { Button, cn } from '../../../components/ui'
import { cashSuggestions } from '../../../domain/pos/cash-suggestions'
import { PAYMENT_METHOD_LABELS, type OrderQuote, type PaymentMethod } from '../../../types/pos'
import { formatCurrency, formatNumber, settlementAmount } from '../../../utils/format'
import { usePosStore } from '../pos-store'
import { PriceBreakdown } from './PriceBreakdown'
import { PromotionPanel } from './PromotionPanel'

const METHOD_ICONS: Record<PaymentMethod, typeof Banknote> = { CASH: Banknote, BANK_TRANSFER: Landmark, CARD: CreditCard }

interface PaymentPanelProps {
  quote: OrderQuote | undefined
  quoting: boolean
  disabled: boolean
  completing: boolean
  savingDraft: boolean
  onComplete: () => void
  onSaveDraft: () => void
}

/**
 * POS-03: ưu đãi, tổng tiền, phương thức thanh toán (1 phương thức/đơn, luật 38),
 * chặn hoàn tất khi tiền mặt thiếu (luật 39). Chỉ làm tròn tiền phải trả khi thanh toán tiền mặt.
 */
export function PaymentPanel({ quote, quoting, disabled, completing, savingDraft, onComplete, onSaveDraft }: PaymentPanelProps) {
  const breakdownId = useId()
  const itemCount = usePosStore((s) => s.items.length)
  const method = usePosStore((s) => s.paymentMethod)
  const setPayment = usePosStore((s) => s.setPayment)
  const received = usePosStore((s) => s.amountReceived)
  const setReceived = usePosStore((s) => s.setReceived)
  const isExchange = usePosStore((s) => s.exchangeReturnId !== null)
  const [showBreakdown, setShowBreakdown] = useState(false)

  const rawDue = quote?.amountDue ?? 0
  const due = settlementAmount(rawDue, method)
  const discount = quote?.discountAmount ?? 0
  const receivedNumber = Number(received) || 0
  const cashShort = method === 'CASH' && receivedNumber < due
  const hasIssues = (quote?.issues.length ?? 0) > 0
  const canComplete = !disabled && itemCount > 0 && Boolean(quote) && !quoting && !hasIssues && !cashShort && due >= 0

  return (
    <section className="shrink-0 border-t border-line" aria-label="Thanh toán">
      <div className="p-3 pb-2">
        <PromotionPanel quote={quote} quoting={quoting} disabled={disabled} />
      </div>

      {/* Dính đáy cột đơn hàng: tổng tiền và nút hoàn tất không bao giờ trôi khỏi màn hình */}
      <div
        className="sticky bottom-0 z-20 space-y-2 rounded-b-2xl bg-white px-3 pb-3"
        aria-label="Khu vực chốt thanh toán cố định"
      >
        <PriceBreakdown
          id={breakdownId}
          open={showBreakdown}
          quote={quote}
          isExchange={isExchange}
          roundingAdjustment={due - rawDue}
          roundingNote={
            method === 'CASH' ? 'Tiền mặt · làm tròn đến 1.000 đ' : `${PAYMENT_METHOD_LABELS[method]} · không làm tròn`
          }
        />
        <div className="flex items-center justify-between gap-3 rounded-xl bg-accent-soft px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-accent">Tổng tiền phải trả</p>
            <button
              type="button"
              aria-expanded={showBreakdown}
              aria-controls={breakdownId}
              onClick={() => setShowBreakdown((v) => !v)}
              onBlur={() => setShowBreakdown(false)}
              onKeyDown={(e) => e.key === 'Escape' && setShowBreakdown(false)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs text-ink-soft hover:underline"
            >
              {discount > 0 ? <span className="font-semibold text-success">Đã giảm {formatCurrency(discount)}</span> : 'Chi tiết'}
              <ChevronDown className={cn('size-3.5 transition-transform', !showBreakdown && 'rotate-180')} aria-hidden="true" />
            </button>
          </div>
          <div className="text-right">
            <p
              className={cn('text-2xl font-extrabold leading-tight tabular-nums text-accent transition-opacity', quoting && 'opacity-50')}
              aria-live="polite"
            >
              {formatCurrency(due)}
            </p>
            {quote && quote.pointsToEarn > 0 && (
              <p className="text-xs text-muted">Tích {formatNumber(quote.pointsToEarn)} điểm</p>
            )}
          </div>
        </div>

        <div role="radiogroup" aria-label="Phương thức thanh toán" className="grid grid-cols-3 gap-1.5">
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
                className={cn(
                  'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
                  method === m ? 'border-accent bg-accent text-white' : 'border-line bg-white text-ink-soft hover:bg-card'
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            )
          })}
        </div>

        {method === 'CASH' && (
          <div className="space-y-1.5">
            <div className="flex h-9 items-center rounded-xl border border-line bg-white pl-3 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
              <label className="shrink-0 text-xs font-semibold text-ink-soft" htmlFor="pos-received">
                Tiền khách đưa (đ)
              </label>
              <input
                id="pos-received"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={received ? formatNumber(received) : ''}
                disabled={disabled}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setReceived(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="h-full min-w-0 flex-1 rounded-xl bg-transparent px-3 text-right text-base font-bold tabular-nums text-ink outline-none"
              />
            </div>
            {due > 0 && (
              <div className="flex gap-1.5" role="group" aria-label="Chọn nhanh tiền khách đưa">
                {[due, ...cashSuggestions(due)].map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    disabled={disabled || quoting}
                    aria-pressed={receivedNumber === amount}
                    onClick={() => setReceived(String(amount))}
                    className={cn(
                      'h-7 flex-1 cursor-pointer rounded-lg border px-1 text-xs font-semibold tabular-nums transition disabled:cursor-not-allowed',
                      receivedNumber === amount
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-card text-ink-soft hover:bg-accent-soft'
                    )}
                  >
                    {amount === due ? 'Vừa đủ' : formatNumber(amount)}
                  </button>
                ))}
              </div>
            )}
            {due > 0 && (
              <p
                aria-live="polite"
                className={cn('text-xs font-semibold', !received ? 'text-muted' : cashShort ? 'text-danger' : 'text-success')}
              >
                {!received
                  ? 'Nhập số tiền hoặc chọn nhanh để tính tiền thừa'
                  : cashShort
                    ? `Khách đưa thiếu ${formatCurrency(due - receivedNumber)}, chưa thể hoàn tất`
                    : `Tiền thừa trả khách: ${formatCurrency(receivedNumber - due)}`}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <Button
            variant="secondary"
            className="shrink-0 px-3"
            disabled={disabled || itemCount === 0}
            loading={savingDraft}
            onClick={onSaveDraft}
          >
            Lưu nháp
          </Button>
          <Button
            className="min-w-0 flex-1 px-3"
            icon={
              method === 'BANK_TRANSFER' ? (
                <QrCode className="size-4" aria-hidden="true" />
              ) : (
                <Printer className="size-4" aria-hidden="true" />
              )
            }
            disabled={!canComplete}
            loading={completing}
            onClick={onComplete}
          >
            {method === 'BANK_TRANSFER' ? 'Tạo QR chờ thanh toán' : 'In hóa đơn và hoàn tất'}
            <kbd className="rounded bg-white/20 px-1 font-sans text-[10px]">F9</kbd>
          </Button>
        </div>
      </div>
    </section>
  )
}
