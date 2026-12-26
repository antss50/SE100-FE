import { Coins, List, TicketPercent, X } from 'lucide-react'
import { useState } from 'react'
import { useCan } from '../../../app/usePermission'
import { cn, NumberInput } from '../../../components/ui'
import type { OrderQuote } from '../../../types/pos'
import { formatCurrency, formatNumber } from '../../../utils/format'
import { usePosStore } from '../pos-store'
import { VoucherPickerModal } from './VoucherPickerModal'

interface PromotionPanelProps {
  quote: OrderQuote | undefined
  quoting: boolean
  disabled: boolean
}

/** Thông báo của máy chủ nói về mã này (sai mã, chưa đủ điều kiện, ưu đãi khác lợi hơn). */
const messageAbout = (quote: OrderQuote | undefined, code: string) =>
  code ? quote?.messages.find((m) => m.toUpperCase().includes(`MÃ ${code.toUpperCase()} `)) : undefined

/** PROM-03, CUS-04: những ưu đãi thu ngân phải thao tác (voucher, điểm). Ưu đãi tự động nằm ở chi tiết tính tiền. */
export function PromotionPanel({ quote, quoting, disabled }: PromotionPanelProps) {
  const canVoucher = useCan('PROMOTION_APPLY_VOUCHER')
  const canBrowse = useCan('PROMOTION_VIEW')
  const canRedeem = useCan('LOYALTY_REDEEM')
  const customerId = usePosStore((s) => s.customerId)
  const voucherCode = usePosStore((s) => s.voucherCode)
  const setVoucher = usePosStore((s) => s.setVoucher)
  const pointsRequested = usePosStore((s) => s.pointsRequested)
  const setPoints = usePosStore((s) => s.setPoints)
  const [voucherInput, setVoucherInput] = useState('')
  const [picking, setPicking] = useState(false)

  const maxPoints = quote?.maxRedeemablePoints ?? 0
  const rejection = quoting ? undefined : messageAbout(quote, voucherCode)
  const otherMessages = (quote?.messages ?? []).filter((m) => m !== messageAbout(quote, voucherCode))
  const showPoints = canRedeem && customerId !== null && (maxPoints > 0 || pointsRequested > 0)

  const apply = (code: string) => {
    const normalized = code.trim().toUpperCase()
    if (!normalized) return
    setVoucher(normalized)
    setVoucherInput('')
  }

  const voucherNote = rejection
    ? rejection
    : quoting
      ? 'Đang kiểm tra...'
      : quote
        ? `${quote.orderPromotionName ?? 'Đã áp dụng'} · −${formatCurrency(quote.orderDiscountAmount)}`
        : 'Sẽ kiểm tra khi giỏ có sản phẩm'

  return (
    <div className="space-y-2">
      {canVoucher &&
        (voucherCode ? (
          <div
            className={cn(
              'flex min-h-9 items-center gap-2 rounded-xl border border-dashed px-3 py-1',
              rejection ? 'border-warning/50 bg-warning-soft text-warning' : 'border-success/50 bg-success-soft text-success'
            )}
          >
            <TicketPercent className="size-4 shrink-0" aria-hidden="true" />
            <p role="status" className="min-w-0 flex-1 text-xs leading-snug">
              {!rejection && <strong className="mr-1.5 font-mono">{voucherCode}</strong>}
              {voucherNote}
            </p>
            <button
              type="button"
              aria-label={`Bỏ mã ${voucherCode}`}
              title="Bỏ mã"
              disabled={disabled}
              onClick={() => setVoucher('')}
              className="cursor-pointer rounded-lg p-1 hover:bg-black/5"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              apply(voucherInput)
            }}
          >
            <div className="flex h-9 min-w-0 flex-1 items-center rounded-xl border border-line bg-white pl-3 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
              <TicketPercent className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                aria-label="Mã voucher"
                value={voucherInput}
                disabled={disabled}
                autoComplete="off"
                onChange={(e) => setVoucherInput(e.target.value)}
                placeholder="Nhập mã voucher"
                className="min-w-0 flex-1 bg-transparent px-2 text-sm uppercase outline-none placeholder:normal-case"
              />
              <button
                type="submit"
                disabled={disabled || !voucherInput.trim()}
                className="h-full cursor-pointer rounded-r-xl px-3 text-xs font-bold text-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:text-muted/60 disabled:hover:bg-transparent"
              >
                Áp mã
              </button>
            </div>
            {canBrowse && (
              <button
                type="button"
                aria-label="Chọn voucher từ danh sách"
                title="Chọn voucher từ danh sách"
                disabled={disabled}
                onClick={() => setPicking(true)}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-line text-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
              >
                <List className="size-4" aria-hidden="true" />
              </button>
            )}
          </form>
        ))}

      {showPoints && (
        <div className="flex h-9 items-center rounded-xl border border-line bg-white pl-3 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
          <Coins className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <NumberInput
            min={0}
            max={maxPoints}
            value={pointsRequested || ''}
            disabled={disabled}
            aria-label="Số điểm muốn dùng"
            inputMode="numeric"
            onChange={(e) => {
              const wanted = Math.max(0, Math.floor(Number(e.target.value) || 0))
              setPoints(quote ? Math.min(wanted, maxPoints) : wanted)
            }}
            placeholder={`Dùng điểm, tối đa ${formatNumber(maxPoints)}`}
            className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
          />
          {quote && quote.pointsUsed > 0 && (
            <span className="shrink-0 text-xs font-semibold text-success">−{formatCurrency(quote.pointsDiscountAmount)}</span>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPoints(pointsRequested > 0 ? 0 : maxPoints)}
            className="h-full shrink-0 cursor-pointer rounded-r-xl px-3 text-xs font-bold text-accent hover:bg-accent-soft"
          >
            {pointsRequested > 0 ? 'Bỏ dùng' : 'Tối đa'}
          </button>
        </div>
      )}

      {otherMessages.map((m) => (
        <p key={m} className="text-xs font-medium text-warning">
          {m}
        </p>
      ))}

      {picking && (
        <VoucherPickerModal
          customerId={customerId}
          onClose={() => setPicking(false)}
          onPick={(code) => {
            apply(code)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}
