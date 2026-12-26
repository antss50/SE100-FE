import { X } from 'lucide-react'
import type { RefObject } from 'react'
import { formatNumber, getInitials } from '../../../utils/format'
import { usePosCustomer } from '../hooks/usePosCustomer'
import { usePosStore } from '../pos-store'
import { CustomerSearch } from './CustomerSearch'

interface CustomerPanelProps {
  phoneRef: RefObject<HTMLInputElement | null>
  disabled: boolean
}

/** CUS-04: khách của đơn. Chưa có thì hiện ô tìm; đã gắn thì thu về một dòng. Dùng điểm nằm ở khối ưu đãi. */
export function CustomerPanel({ phoneRef, disabled }: CustomerPanelProps) {
  const customerId = usePosStore((s) => s.customerId)
  const setCustomer = usePosStore((s) => s.setCustomer)
  const { data, isError } = usePosCustomer()
  const customer = customerId === null ? undefined : data?.data

  return (
    <section className="relative z-30 shrink-0 border-b border-line p-3" aria-label="Khách hàng">
      {customerId === null ? (
        <CustomerSearch inputRef={phoneRef} disabled={disabled} onSelect={setCustomer} />
      ) : (
        <div className="flex h-9 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent" aria-hidden="true">
            {customer ? getInitials(customer.fullName) : '…'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight text-ink">
              {customer?.fullName ?? (isError ? 'Không tải được thông tin khách' : 'Đang tải khách hàng...')}
            </p>
            {customer && (
              <p className="truncate text-xs text-muted tabular-nums">
                {customer.phoneNumber} · <span className="font-semibold text-accent">{customer.tier.tierName}</span> ·{' '}
                {formatNumber(customer.rewardPoints)} điểm
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Bỏ khách hàng"
            title="Bỏ khách hàng khỏi đơn"
            disabled={disabled}
            onClick={() => setCustomer(null)}
            className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}
