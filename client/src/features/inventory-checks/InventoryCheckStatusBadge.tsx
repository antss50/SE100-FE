import { StatusBadge, type StatusTone } from '../../components/ui'
import type { InventoryCheckStatus, InventoryCheckType } from '../../types/inventory'

export const CHECK_TYPE_LABELS: Record<InventoryCheckType, string> = {
  WAREHOUSE: 'Trong kho (theo lô)',
  DISPLAY: 'Hàng trưng bày (theo sản phẩm)',
}

const META: Record<InventoryCheckStatus, { tone: StatusTone; label: string }> = {
  SCHEDULED: { tone: 'info', label: 'Đã lên lịch' },
  IN_PROGRESS: { tone: 'info', label: 'Đang kiểm kê' },
  COMPLETED: { tone: 'success', label: 'Hoàn tất' },
  WAITING_APPROVAL: { tone: 'warning', label: 'Chờ duyệt' },
  APPROVED: { tone: 'success', label: 'Hoàn tất' },
  REJECTED: { tone: 'danger', label: 'Từ chối' },
  CANCELLED: { tone: 'neutral', label: 'Đã hủy' },
  NO_DIFFERENCE: { tone: 'success', label: 'Hoàn tất, không chênh lệch' },
}

export function InventoryCheckStatusBadge({ status, recordType }: { status: InventoryCheckStatus; recordType?: 'SCHEDULE' | 'CHECK' }) {
  const meta = META[status]
  const label = recordType === 'SCHEDULE' ? status === 'SCHEDULED' ? 'Chờ thực hiện' : status === 'IN_PROGRESS' ? 'Đang thực hiện' : status === 'COMPLETED' ? 'Hoàn thành' : meta.label : meta.label
  return <StatusBadge tone={meta.tone}>{label}</StatusBadge>
}

export function InventoryCheckTypeBadge({ checkType }: { checkType?: InventoryCheckType }) {
  const type = checkType ?? 'WAREHOUSE'
  return (
    <StatusBadge tone={type === 'DISPLAY' ? 'warning' : 'neutral'}>
      {type === 'DISPLAY' ? 'Hàng trưng bày' : 'Trong kho'}
    </StatusBadge>
  )
}
