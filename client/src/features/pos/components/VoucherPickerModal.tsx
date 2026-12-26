import { useQuery } from '@tanstack/react-query'
import { EmptyState, ErrorState, LoadingState, Modal } from '../../../components/ui'
import { queryKeys } from '../../../lib/query-keys'
import { promotionsService } from '../../../services/promotions.service'
import { summarizePromotion } from '../../../types/promotions'
import { getErrorMessage } from '../../../utils/error'
import { formatDate } from '../../../utils/format'

const PARAMS = { type: 'VOUCHER', status: 'ACTIVE', phase: 'RUNNING', page: 1, pageSize: 50 } as const

interface VoucherPickerModalProps {
  customerId: number | null
  onPick: (code: string) => void
  onClose: () => void
}

/** PROM-03: chọn voucher đang chạy thay vì nhớ mã. Điều kiện cuối cùng vẫn do máy chủ kiểm khi tính giá. */
export function VoucherPickerModal({ customerId, onPick, onClose }: VoucherPickerModalProps) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.promotions.list(PARAMS),
    queryFn: () => promotionsService.list(PARAMS),
  })
  // Voucher riêng 1 khách chỉ hiện khi đúng khách đó đang gắn vào đơn (luật 11)
  const vouchers = (data?.data.items ?? []).filter((v) => v.voucherCode && (v.customerId === null || v.customerId === customerId))

  return (
    <Modal open onClose={onClose} title="Chọn voucher" description="Các mã đang trong thời gian áp dụng.">
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : vouchers.length === 0 ? (
        <EmptyState title="Hiện không có voucher nào đang chạy" />
      ) : (
        <ul className="space-y-2">
          {vouchers.map((v) => {
            const usedUp = v.usageLimit !== null && v.usedCount >= v.usageLimit
            return (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={usedUp}
                  onClick={() => onPick(v.voucherCode ?? '')}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-left hover:border-accent hover:bg-accent-soft/60 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{v.promotionName}</span>
                    <span className="block text-xs text-muted">
                      {summarizePromotion(v)} · HSD {formatDate(v.endAt)}
                      {v.minTierName && ` · từ ${v.minTierName}`}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-lg border border-dashed border-accent/50 bg-white px-2 py-1 font-mono text-xs font-bold text-accent">
                    {usedUp ? 'Hết lượt' : v.voucherCode}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
