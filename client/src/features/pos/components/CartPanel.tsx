import { useQueries } from '@tanstack/react-query'
import { AlertTriangle, Gift, Minus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePosStore } from '../pos-store'
import { queryKeys } from '../../../lib/query-keys'
import { ordersService } from '../../../services/orders.service'
import type { OrderQuote, QuoteLine } from '../../../types/pos'
import { formatCurrency } from '../../../utils/format'
import { formatDate } from '../../../utils/format'
import { LotPickerModal } from './LotPickerModal'

interface CartPanelProps {
  quote: OrderQuote | undefined
  disabled: boolean
}

/** Giỏ hàng: số lượng, lô được chọn (FEFO hoặc đổi tay), khuyến mãi áp trên từng dòng, quà tặng. */
export function CartPanel({ quote, disabled }: CartPanelProps) {
  const items = usePosStore((s) => s.items)
  const names = usePosStore((s) => s.names)
  const setQuantity = usePosStore((s) => s.setQuantity)
  const setTakeFromDisplay = usePosStore((s) => s.setTakeFromDisplay)
  const removeProduct = usePosStore((s) => s.removeProduct)
  const reset = usePosStore((s) => s.reset)
  const selectedProductId = usePosStore((s) => s.selectedProductId)
  const setSelectedProductId = usePosStore((s) => s.setSelectedProductId)
  const [pickLot, setPickLot] = useState<{ productId: number; name: string } | null>(null)
  const [stockWarning, setStockWarning] = useState<number | null>(null)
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
    const el = cartListRef.current.querySelector<HTMLElement>(`[data-pos-cart-item-id="${selectedProductId}"]`)
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedProductId])

  const byProduct = useMemo(() => {
    const map = new Map<number, QuoteLine[]>()
    for (const l of quote?.lines ?? []) map.set(l.productId, [...(map.get(l.productId) ?? []), l])
    return map
  }, [quote])
  const gifts = (quote?.lines ?? []).filter((l) => l.lineType === 'GIFT')
  const count = items.reduce((n, i) => n + i.quantity, 0)

  return (
    <section className="rounded-2xl border border-line bg-white" aria-label="Giỏ hàng">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-base font-bold text-ink">
          Giỏ hàng <span className="ml-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">{count} món</span>
        </h2>
        {items.length > 0 && !disabled && (
          <button type="button" onClick={() => { reset(); setStockWarning(null) }} className="text-xs font-semibold text-danger hover:underline">
            Xóa giỏ
          </button>
        )}
      </div>
      <ul ref={cartListRef} className="max-h-72 divide-y divide-line overflow-y-auto">
        {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">Chưa có sản phẩm. Quét mã hoặc chọn từ danh sách.</li>}
        {items.map((item, index) => {
          const lines = (byProduct.get(item.productId) ?? []).filter((l) => l.lineType === 'NORMAL')
          const name = lines[0]?.productName ?? names[item.productId] ?? `Sản phẩm #${item.productId}`
          const gross = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0)
          const net = lines.reduce((s, l) => s + l.lineTotal, 0)
          const allocations = lines.flatMap((l) => l.allocations)
          const promoNames = [...new Set(lines.map((l) => l.linePromotionName).filter((n): n is string => Boolean(n)))]
          const lots = new Map<string, { qty: number; exp: string; overridden: boolean }>()
          for (const a of allocations) {
            const prev = lots.get(a.lotCode)
            lots.set(a.lotCode, { qty: (prev?.qty ?? 0) + a.quantity, exp: a.expDate, overridden: a.overridden })
          }
          const isSelected = item.productId === selectedProductId
          const availableLots = lotQueries[index]?.data?.data
          const warehouseQty = availableLots?.reduce((sum, lot) => sum + lot.warehouseQty, 0) ?? lines[0]?.warehouseQty
          const displayQty = availableLots?.reduce((sum, lot) => sum + lot.displayQty, 0) ?? lines[0]?.displayQty
          const availableQty = (item.takeFromDisplay ?? true) ? displayQty : warehouseQty
          const issue = quote?.issues.find((entry) => entry.productId === item.productId)
          const takeFromDisplay = item.takeFromDisplay ?? true
          const otherQty = takeFromDisplay ? warehouseQty : displayQty
          return (
            <li
              key={item.productId}
              data-pos-cart-item-id={item.productId}
              tabIndex={0}
              aria-selected={isSelected}
              onClick={() => setSelectedProductId(item.productId)}
              onFocus={() => setSelectedProductId(item.productId)}
              className={`px-4 py-3 cursor-pointer transition-all ${
                isSelected
                  ? 'bg-accent-soft/70 border-l-4 border-l-accent ring-1 ring-accent/30 shadow-2xs'
                  : 'hover:bg-neutral-soft/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm font-semibold ${isSelected ? 'text-accent font-bold' : 'text-ink'}`}>{name}</p>
                <button
                  type="button"
                  aria-label={`Bỏ ${name} khỏi giỏ`}
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation()
                    removeProduct(item.productId)
                    setStockWarning(null)
                  }}
                  className="rounded-lg p-1 text-muted hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-1" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={takeFromDisplay}
                  aria-label={`Lấy hàng trên kệ: ${name}`}
                  disabled={disabled || otherQty === undefined || otherQty <= 0}
                  onClick={() => {
                    setTakeFromDisplay(item.productId, !takeFromDisplay)
                    setStockWarning(null)
                  }}
                  className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-ink disabled:opacity-60"
                >
                  <span>Lấy hàng trên kệ</span>
                  <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${takeFromDisplay ? 'bg-accent' : 'bg-muted/50'}`} aria-hidden="true">
                    <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform ${takeFromDisplay ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                  </span>
                </button>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {lots.size === 0
                  ? 'Đang tính lô...'
                  : [...lots].map(([code, l]) => (
                      <span key={code} className="mr-2">
                        Lô {code} ×{l.qty} · HSD {formatDate(l.exp)}
                        {l.overridden ? ' (đổi tay)' : ''}
                      </span>
                    ))}
                {!disabled && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setPickLot({ productId: item.productId, name })
                    }}
                    className="font-semibold text-accent hover:underline"
                  >
                    Đổi lô
                  </button>
                )}
              </p>
              {(issue || (availableQty !== undefined && item.quantity > availableQty) || stockWarning === item.productId) && (
                <p role="alert" className="mt-2 flex items-start gap-1 text-xs font-semibold text-danger">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {issue?.message ?? `Không đủ hàng ${takeFromDisplay ? 'trên kệ' : 'trong kho'} (${availableQty ?? 0} khả dụng). Hãy chủ động đổi vị trí lấy hàng hoặc giảm số lượng.`}
                </p>
              )}
              <div className="mt-2 flex items-center justify-between" onClick={(e) => e.stopPropagation()}>
                <div className="inline-flex items-center rounded-xl border border-line">
                  <button
                    type="button"
                    aria-label={`Giảm số lượng ${name}`}
                    disabled={disabled}
                    onClick={() => {
                      setQuantity(item.productId, item.quantity - 1)
                      setStockWarning(null)
                    }}
                    className="p-2 text-ink-soft hover:bg-card"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-8 text-center text-sm font-semibold" aria-label={`Số lượng ${name}`}>
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`Tăng số lượng ${name}`}
                    disabled={disabled}
                    onClick={() => {
                      if (availableQty === undefined || item.quantity >= availableQty) {
                        setStockWarning(item.productId)
                        return
                      }
                      setQuantity(item.productId, item.quantity + 1)
                      setStockWarning(null)
                    }}
                    className="p-2 text-ink-soft hover:bg-card"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="text-right">
                  {gross !== net && gross > 0 && <p className="text-xs text-muted line-through">{formatCurrency(gross)}</p>}
                  <p className="text-sm font-bold text-ink">{lines.length ? formatCurrency(net) : '—'}</p>
                </div>
              </div>
              {promoNames.length > 0 && (
                <p className="mt-1 text-xs font-medium text-success">T1 · {promoNames.join(', ')}</p>
              )}
            </li>
          )
        })}
        {gifts.map((g) => (
          <li key={g.key} className="flex items-center gap-2 bg-success-soft/40 px-4 py-2.5 text-sm">
            <Gift className="size-4 text-success" aria-hidden="true" />
            <span className="flex-1">
              <span className="font-semibold">{g.productName}</span> ×{g.quantity} · quà tặng
              {g.linePromotionName ? ` (${g.linePromotionName})` : ''}
            </span>
            <span className="font-bold text-success">0 đ</span>
          </li>
        ))}
      </ul>
      {pickLot && <LotPickerModal productId={pickLot.productId} productName={pickLot.name} onClose={() => setPickLot(null)} />}
    </section>
  )
}
