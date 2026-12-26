import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCan } from '../../app/usePermission'
import { Button, DataTable, PageHeader, Pagination, type Column } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import type { InventoryCheck, InventoryCheckStatus, InventoryCheckType } from '../../types/inventory'
import { getErrorMessage } from '../../utils/error'
import { formatDateTime, formatNumber } from '../../utils/format'
import { InventoryCheckStatusBadge, InventoryCheckTypeBadge } from './InventoryCheckStatusBadge'

type Tab = 'SCHEDULE' | 'CHECK'
const completeStatuses = new Set<InventoryCheckStatus>(['COMPLETED', 'NO_DIFFERENCE', 'APPROVED'])

export function InventoryChecksListPage() {
  const navigate = useNavigate()
  const canSchedule = useCan('STOCK_ADJUST_APPROVE')
  const [tab, setTab] = useState<Tab>('SCHEDULE')
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<InventoryCheckStatus | 'ALL'>('ALL')
  const [checkType, setCheckType] = useState<InventoryCheckType | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const params = { recordType: tab, keyword, status, checkType, page, pageSize: 10 }
  const { data, isLoading, error, refetch } = useQuery({ queryKey: queryKeys.inventoryChecks.list(params), queryFn: () => inventoryChecksService.list(params), placeholderData: (prev) => prev })
  const open = (item: InventoryCheck) => navigate(`/inventory-checks/${item.id}`)
  const action: Column<InventoryCheck> = { key: 'action', header: 'Thao tác', render: (item) => <button type="button" className="font-semibold text-accent hover:underline" onClick={(event) => { event.stopPropagation(); if (tab === 'SCHEDULE' && !canSchedule && item.linkedCheckId && (item.status === 'IN_PROGRESS' || completeStatuses.has(item.status))) navigate(`/inventory-checks/${item.linkedCheckId}`); else open(item) }}>
    {tab === 'SCHEDULE' && !canSchedule && item.status === 'SCHEDULED' ? 'Lập phiếu' : tab === 'SCHEDULE' && !canSchedule && item.status === 'IN_PROGRESS' ? 'Tiếp tục kiểm kê' : tab === 'SCHEDULE' && !canSchedule && completeStatuses.has(item.status) ? 'Xem kết quả' : 'Xem chi tiết'}
  </button> }
  const type: Column<InventoryCheck> = { key: 'type', header: 'Loại kiểm kê', render: (item) => <InventoryCheckTypeBadge checkType={item.checkType} /> }
  const assignee: Column<InventoryCheck> = { key: 'assignee', header: tab === 'SCHEDULE' ? 'Nhân viên được phân công' : 'Nhân viên kiểm kê', render: (item) => item.assignedToName ?? '—' }
  const scope: Column<InventoryCheck> = { key: 'scope', header: 'Phạm vi kiểm kê', render: (item) => item.scopeNote || (item.checkType === 'WAREHOUSE' ? `${item.batchIds?.length ?? 0} lô` : `${item.productIds?.length ?? 0} sản phẩm`) }
  const state: Column<InventoryCheck> = { key: 'status', header: 'Trạng thái', render: (item) => <InventoryCheckStatusBadge status={item.status} recordType={tab} /> }
  const columns: Column<InventoryCheck>[] = tab === 'SCHEDULE' ? [
    { key: 'code', header: 'Mã lịch', render: (item) => <span className="font-mono font-semibold">{item.checkCode}</span> }, type,
    { key: 'scheduled', header: 'Thời gian dự kiến', render: (item) => formatDateTime(item.scheduledAt) }, assignee, scope, state, action,
  ] : [
    { key: 'code', header: 'Mã phiếu / Lịch liên kết', render: (item) => <><p className="font-mono font-semibold">{item.checkCode}</p><p className="text-xs text-muted">{item.scheduleCode ? `Lịch ${item.scheduleCode}` : '—'}</p></> },
    type,
    { key: 'started', header: 'Thời gian bắt đầu', render: (item) => formatDateTime(item.snapshotAt) }, assignee, scope,
    { key: 'lines', header: 'Số dòng kiểm kê', align: 'right', render: (item) => formatNumber(item.lineCount) },
    { key: 'diff', header: 'Số dòng chênh lệch', align: 'right', render: (item) => item.submittedAt ? formatNumber(item.differenceLineCount) : '—' },
    { key: 'net', header: 'Chênh lệch ròng', align: 'right', render: (item) => item.submittedAt ? `${item.totalDifference > 0 ? '+' : ''}${formatNumber(item.totalDifference)}` : '—' }, state, action,
  ]

  return <div className="space-y-6">
    <PageHeader title="Kiểm kê hàng hóa" description="Quản lý lên lịch và phân công; nhân viên kho lập phiếu, kiểm đếm và hoàn tất." breadcrumbs={[{ label: 'Kho & hàng hóa' }, { label: 'Kiểm kê hàng hóa' }]}
      actions={canSchedule && tab === 'SCHEDULE' ? <Button icon={<Plus className="size-4" />} onClick={() => navigate('/inventory-checks/new')}>Lên lịch kiểm kê</Button> : undefined} />
    <div className="rounded-2xl border border-line bg-white">
      <div className="flex gap-1 border-b border-line p-2" role="tablist" aria-label="Loại hồ sơ kiểm kê">
        {(['SCHEDULE', 'CHECK'] as const).map((value) => <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => { setTab(value); setPage(1); setStatus('ALL') }} className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-accent text-white' : 'text-muted hover:bg-accent-soft'}`}>{value === 'SCHEDULE' ? 'Lịch kiểm kê' : 'Phiếu kiểm kê'}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <label className="min-w-64 flex-1"><span className="sr-only">Tìm kiếm kiểm kê</span><input value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1) }} placeholder="Tìm mã, phạm vi hoặc nhân viên..." className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent" /></label>
        <label><span className="sr-only">Lọc trạng thái</span><select value={status} onChange={(event) => { setStatus(event.target.value as InventoryCheckStatus | 'ALL'); setPage(1) }} className="rounded-xl border border-line bg-white px-3 py-2 text-sm"><option value="ALL">Tất cả trạng thái</option>
          {tab === 'SCHEDULE' ? <><option value="SCHEDULED">Chờ thực hiện</option><option value="IN_PROGRESS">Đang thực hiện</option><option value="COMPLETED">Hoàn thành</option><option value="CANCELLED">Đã hủy</option></> : <><option value="IN_PROGRESS">Đang kiểm kê</option><option value="COMPLETED">Hoàn tất</option><option value="NO_DIFFERENCE">Không chênh lệch</option><option value="CANCELLED">Đã hủy</option></>}
        </select></label>
        <label><span className="sr-only">Lọc loại kiểm kê</span><select value={checkType} onChange={(event) => { setCheckType(event.target.value as InventoryCheckType | 'ALL'); setPage(1) }} className="rounded-xl border border-line bg-white px-3 py-2 text-sm"><option value="ALL">Mọi loại kiểm kê</option><option value="WAREHOUSE">Trong kho</option><option value="DISPLAY">Trưng bày</option></select></label>
      </div>
      <DataTable caption={tab === 'SCHEDULE' ? 'Danh sách lịch kiểm kê' : 'Danh sách phiếu kiểm kê'} columns={columns} rows={data?.data.items} rowKey={(item) => item.id} loading={isLoading} error={error ? getErrorMessage(error) : null} onRetry={() => void refetch()} emptyTitle={tab === 'SCHEDULE' ? 'Chưa có lịch kiểm kê' : 'Chưa có phiếu kiểm kê'} onRowClick={open} />
      {data && <div className="border-t border-line p-4"><Pagination page={data.data.page} pageSize={data.data.pageSize} totalItems={data.data.totalItems} onPageChange={setPage} unit={tab === 'SCHEDULE' ? 'lịch' : 'phiếu'} /></div>}
    </div>
  </div>
}
