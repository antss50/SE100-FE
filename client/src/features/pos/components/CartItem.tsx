import { AlertTriangle, ArrowLeftRight, Tag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../../components/ui'
import type { CartItemInput, PosLot, QuoteIssue, QuoteLine } from '../../../types/pos'
import { formatCurrency, formatDate } from '../../../utils/format'
import { usePosStore } from '../pos-store'
import { QuantityStepper } from './QuantityStepper'

interface CartItemProps {
  item: CartItemInput
  /** Dòng tính giá của máy chủ cho sản phẩm này (bỏ dòng quà). */
  lines: QuoteLine[]
  lots: PosLot[] | undefined
  issue: QuoteIssue | undefined
  /** Đang tính lại giá: giữ số cũ nhưng làm mờ để giỏ không nhấp nháy. */
  updating: boolean
  disabled: boolean
  onPickLot: (name: string) => void
}

/** Một dòng giỏ hàng: tên + thành tiền, lô FEFO, rồi hàng thao tác (số lượng, vị trí lấy hàng, bỏ). */
export function CartItem({ item, lines, lots, issue, updating, disabled, onPickLot }: CartItemProps) {
  const storedName = usePosStore((s) => s.names[item.productId])
  const isSelected = usePosStore((s) => s.selectedProductId === item.productId)
  const setSelectedProductId = usePosStore((s) => s.setSelectedProductId)
  const setQuantity = usePosStore((s) => s.setQuantity)
  const setTakeFromDisplay = usePosStore((s) => s.setTakeFromDisplay)
  const removeProduct = usePosStore((s) => s.removeProduct)
  const [stockWarning, setStockWarning] = useState(false)

  const name = lines[0]?.productName ?? storedName ?? `Sản phẩm #${item.productId}`
  const gross = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0)
  const net = lines.reduce((sum, l) => sum + l.lineTotal, 0)
  const promotions = [...new Set(lines.map((l) => l.linePromotionName).filter((n): n is string => Boolean(n)))].join(', ')

  const allocated = new Map<string, { quantity: number; expDate: string; overridden: boolean }>()
  for (const a of lines.flatMap((l) => l.allocations)) {
    const quantity = (allocated.get(a.lotCode)?.quantity ?? 0) + a.quantity
    allocated.set(a.lotCode, { quantity, expDate: a.expDate, overridden: a.overridden })
  }

  const takeFromDisplay = item.takeFromDisplay ?? true
  const warehouseQty = lots?.reduce((sum, lot) => sum + lot.warehouseQty, 0) ?? lines[0]?.warehouseQty
  const displayQty = lots?.reduce((sum, lot) => sum + lot.displayQty, 0) ?? lines[0]?.displayQty
  const available = takeFromDisplay ? displayQty : warehouseQty
  const otherQty = takeFromDisplay ? warehouseQty : displayQty
  const showWarning = Boolean(issue) || (available !== undefined && item.quantity > available) || stockWarning

  return (
    <li
      data-pos-cart-item-id={item.productId}
      onClick={() => setSelectedProductId(item.productId)}
      onFocus={() => setSelectedProductId(item.productId)}
      className={cn(
        'border-l-4 py-2.5 pl-2 pr-3 transition-colors',
        isSelected ? 'border-l-accent bg-accent-soft/50' : 'border-l-transparent hover:bg-card'
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-ink" title={name}>
          {name}
        </p>
        <p className={cn('shrink-0 text-sm font-bold tabular-nums text-ink', updating && 'opacity-50')}>
          {lines.length ? formatCurrency(net) : '—'}
        </p>
      </div>

      <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-muted">
        <p className="min-w-0">
          {allocated.size === 0
            ? 'Đang tính lô... '
            : [...allocated].map(([code, lot]) => (
                <span key={code} className="mr-1.5">
                  Lô {code}
                  {allocated.size > 1 && ` ×${lot.quantity}`} · HSD {formatDate(lot.expDate)}
                  {lot.overridden ? ' (đổi tay)' : ''}
                </span>
              ))}
          {!disabled && (
            <button
              type="button"
              aria-label={`Đổi lô ${name}`}
              onClick={() => onPickLot(name)}
              className="cursor-pointer font-semibold text-accent hover:underline"
            >
              Đổi lô
            </button>
          )}
        </p>
        {gross > net && <s className={cn('shrink-0 tabular-nums', updating && 'opacity-50')}>{formatCurrency(gross)}</s>}
      </div>

      <div className="mt-1.5 flex items-center gap-2">
        <QuantityStepper
          name={name}
          quantity={item.quantity}
          available={available}
          disabled={disabled}
          onChange={(quantity) => {
            setQuantity(item.productId, quantity)
            setStockWarning(false)
          }}
          onExceed={() => setStockWarning(true)}
        />
        <button
          type="button"
          role="switch"
          aria-checked={takeFromDisplay}
          aria-label={`Lấy hàng trên kệ: ${name}`}
          title={
            otherQty
              ? `Đang lấy ${takeFromDisplay ? 'trên kệ' : 'trong kho'}. Bấm để lấy ${takeFromDisplay ? 'trong kho' : 'trên kệ'} (còn ${otherQty})`
              : `Chỉ còn hàng ${takeFromDisplay ? 'trên kệ' : 'trong kho'}`
          }
          disabled={disabled || otherQty === undefined || otherQty <= 0}
          onClick={() => {
            setTakeFromDisplay(item.productId, !takeFromDisplay)
            setStockWarning(false)
          }}
          className={cn(
            'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60',
            takeFromDisplay ? 'border-line bg-white text-ink-soft hover:bg-accent-soft' : 'border-info/30 bg-info-soft text-info'
          )}
        >
          <ArrowLeftRight className="size-3" aria-hidden="true" />
          {takeFromDisplay ? 'Trên kệ' : 'Trong kho'}
        </button>
        <p className="flex min-w-0 flex-1 items-center gap-1 text-xs font-medium text-success" title={promotions || undefined}>
          {promotions && (
            <>
              <Tag className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{promotions}</span>
            </>
          )}
        </p>
        <button
          type="button"
          aria-label={`Bỏ ${name} khỏi giỏ`}
          title="Bỏ khỏi giỏ"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation()
            removeProduct(item.productId)
          }}
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      {showWarning && (
        <p role="alert" className="mt-1.5 flex items-start gap-1 text-xs font-semibold text-danger">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {issue?.message ??
            `Không đủ hàng ${takeFromDisplay ? 'trên kệ' : 'trong kho'} (${available ?? 0} khả dụng). Hãy chủ động đổi vị trí lấy hàng hoặc giảm số lượng.`}
        </p>
      )}
    </li>
  )
}
