import { useQueries } from '@tanstack/react-query'
import { Gift, ShoppingBag } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from '../../../components/ui'
import { queryKeys } from '../../../lib/query-keys'
import { ordersService } from '../../../services/orders.service'
import type { OrderQuote } from '../../../types/pos'
import { usePosStore } from '../pos-store'
import { CartItem } from './CartItem'
import { LotPickerModal } from './LotPickerModal'

interface CartPanelProps {
  quote: OrderQuote | undefined
  /** Báo giá đang hiện là của giỏ trước, máy chủ đang tính lại. */
  updating?: boolean
  disabled: boolean
}

/** Giỏ hàng: phần co giãn và cuộn riêng của cột đơn hàng, để khối thanh toán luôn nằm trong màn hình. */
export function CartPanel({ quote, updating = false, disabled }: CartPanelProps) {
  const items = usePosStore((s) => s.items)
  const reset = usePosStore((s) => s.reset)
  const selectedProductId = usePosStore((s) => s.selectedProductId)
  const [pickLot, setPickLot] = useState<{ productId: number; name: string } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const cartListRef = useRef<HTMLUListElement | null>(null)
  const lotQueries = useQueries({
    queries: items.map((item) => ({
      queryKey: queryKeys.pos.lots(item.productId),
      queryFn: () => ordersService.posLots(item.productId),
    })),
  })

  // Tự động cuộn đến sản phẩm đang được chọn trong giỏ hàng
  useEffect(() => {
    if (selectedProductId === null || !cartListRef.current) return
    cartListRef.current
      .querySelector<HTMLElement>(`[data-pos-cart-item-id="${selectedProductId}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedProductId])

  const lines = quote?.lines ?? []
  const gifts = lines.filter((l) => l.lineType === 'GIFT')
  const count = items.reduce((n, i) => n + i.quantity, 0)

  return (
    <section className="flex flex-col lg:min-h-28 lg:flex-1" aria-label="Giỏ hàng">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2">
        <h2 className="text-sm font-bold text-ink">
          Giỏ hàng <span className="ml-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">{count} món</span>
        </h2>
        {items.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="cursor-pointer text-xs font-semibold text-muted hover:text-danger hover:underline"
          >
            Xóa giỏ
          </button>
        )}
      </div>
      <ul ref={cartListRef} className="max-h-96 min-h-0 flex-1 divide-y divide-line overflow-y-auto lg:max-h-none">
        {items.length === 0 && (
          <li className="flex h-full flex-col items-center justify-center gap-2 px-4 py-8 text-center text-sm text-muted">
            <ShoppingBag className="size-7 text-accent/40" aria-hidden="true" />
            Quét mã vạch hoặc chọn sản phẩm để bắt đầu đơn.
          </li>
        )}
        {items.map((item, index) => (
          <CartItem
            key={item.productId}
            item={item}
            lines={lines.filter((l) => l.productId === item.productId && l.lineType === 'NORMAL')}
            lots={lotQueries[index]?.data?.data}
            issue={updating ? undefined : quote?.issues.find((entry) => entry.productId === item.productId)}
            updating={updating}
            disabled={disabled}
            onPickLot={(name) => setPickLot({ productId: item.productId, name })}
          />
        ))}
        {items.length > 0 &&
          gifts.map((g) => (
            <li key={g.key} className="flex items-center gap-2 bg-success-soft/50 px-3 py-2 text-xs">
              <Gift className="size-4 shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-ink">
                  {g.productName} ×{g.quantity}
                </span>
                {g.linePromotionName && <span className="block truncate text-muted">{g.linePromotionName}</span>}
              </span>
              <span className="shrink-0 font-bold text-success">Quà tặng</span>
            </li>
          ))}
      </ul>
      {pickLot && <LotPickerModal productId={pickLot.productId} productName={pickLot.name} onClose={() => setPickLot(null)} />}
      <ConfirmDialog
        open={confirmClear}
        title="Xóa giỏ hàng"
        message={`Bỏ ${count} món cùng khách hàng và ưu đãi đang áp dụng khỏi đơn này?`}
        confirmLabel="Xóa giỏ"
        tone="danger"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false)
          reset()
        }}
      />
    </section>
  )
}
