import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Lock, Pencil, Printer } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuthStore } from '../../app/store'
import { useCan } from '../../app/usePermission'
import { Button, ConfirmDialog, DataTable, ErrorState, LoadingState, PageHeader, toast, type Column } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import type { InventoryCheckLine, InventoryCheckStatus } from '../../types/inventory'
import { getErrorMessage } from '../../utils/error'
import { formatDate, formatDateTime, formatNumber } from '../../utils/format'
import { printDocument } from '../../utils/print-document'
import { CheckCountingForm } from './CheckCountingForm'
import { CHECK_TYPE_LABELS, InventoryCheckStatusBadge } from './InventoryCheckStatusBadge'

const CHECK_STATUS_LABELS: Record<InventoryCheckStatus, string> = {
  SCHEDULED: 'Đã lên lịch',
  IN_PROGRESS: 'Đang kiểm kê', COMPLETED: 'Hoàn tất', WAITING_APPROVAL: 'Chờ duyệt',
  APPROVED: 'Hoàn tất', REJECTED: 'Từ chối', CANCELLED: 'Đã hủy',
  NO_DIFFERENCE: 'Hoàn tất, không chênh lệch',
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-muted">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  )
}

/** Chi tiết phiếu kiểm kê: Manager lên lịch & theo dõi; Inventory Staff được phân công nhập số lượng & hoàn tất. */
export function InventoryCheckDetailPage() {
  const { checkId = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const currentUserId = useAuthStore((s) => s.user?.id)
  const canCountPermission = useCan('STOCK_CHECK_CREATE')
  const canSchedule = useCan('STOCK_ADJUST_APPROVE')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [startOpen, setStartOpen] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.inventoryChecks.detail(checkId),
    queryFn: () => inventoryChecksService.get(checkId),
  })
  const check = data?.data
  const historyQuery = useQuery({
    queryKey: [...queryKeys.inventoryChecks.all, 'schedule-history', checkId],
    queryFn: () => inventoryChecksService.history(checkId),
    enabled: check?.recordType === 'SCHEDULE',
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.inventoryChecks.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.stock.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.pos.all })
  }

  const cancel = useMutation({
    mutationFn: () => inventoryChecksService.cancel(Number(checkId)),
    onSuccess: () => {
      toast.success('Đã hủy lịch kiểm kê, các lô được mở khóa')
      setCancelOpen(false)
      refresh()
    },
    onError: (e) => {
      setCancelOpen(false)
      toast.error(getErrorMessage(e))
    },
  })
  const start = useMutation({
    mutationFn: () => inventoryChecksService.start(Number(checkId)),
    onSuccess: (res) => {
      toast.success(`Đã tạo phiếu ${res.data.checkCode} và bắt đầu kiểm kê`)
      setStartOpen(false)
      refresh()
      navigate(`/inventory-checks/${res.data.id}`)
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  if (isLoading) return <LoadingState />
  if (error || !check) return <ErrorState message={getErrorMessage(error, 'Không tìm thấy phiếu kiểm kho')} onRetry={() => void refetch()} />

  const columns: Column<InventoryCheckLine>[] = [
    { key: 'index', header: 'STT', render: (_l, index) => index + 1 },
    {
      key: 'product',
      header: 'Sản phẩm & SKU',
      mergeByGroup: true,
      render: (l) => (
        <div>
          <p className="font-medium">{l.productName}</p>
          <p className="font-mono text-xs text-muted">{l.sku}</p>
        </div>
      ),
      renderMerged: (l, count) => (
        <div>
          <p className="font-medium">{l.productName}</p>
          <p className="font-mono text-xs text-muted">{l.sku}</p>
          {count > 1 && (
            <span className="mt-1 inline-block rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
              {count} lô
            </span>
          )}
        </div>
      ),
    },
    ...(check.checkType === 'WAREHOUSE' ? [{ key: 'lot', header: 'Mã lô', render: (l: InventoryCheckLine) => <span className="font-mono text-xs">{l.lotCode}</span> } as Column<InventoryCheckLine>] : []),
    ...(check.checkType === 'WAREHOUSE' ? [{ key: 'exp', header: 'Hạn sử dụng', render: (l: InventoryCheckLine) => formatDate(l.expDate) } as Column<InventoryCheckLine>] : []),
    { key: 'snap', header: check.checkType === 'DISPLAY' ? 'SL trưng bày theo hệ thống' : 'SL trong kho theo hệ thống', align: 'right', render: (l) => formatNumber(l.snapshotQty) },
    { key: 'counted', header: 'SL thực tế', align: 'right', render: (l) => (l.countedQty === null ? '—' : formatNumber(l.countedQty)) },
    {
      key: 'diff',
      header: 'Chênh lệch',
      align: 'right',
      render: (l) =>
        l.differenceQty === null ? (
          '—'
        ) : (
          <span className={l.differenceQty < 0 ? 'font-semibold text-danger' : l.differenceQty > 0 ? 'font-semibold text-success' : ''}>
            {l.differenceQty > 0 ? '+' : ''}
            {l.differenceQty}
          </span>
        ),
    },
    { key: 'note', header: 'Ghi chú', render: (l) => l.note ?? '—' },
  ]

  const isAssignedStaff = !check.assignedTo || currentUserId === check.assignedTo
  const counting = check.recordType !== 'SCHEDULE' && check.status === 'IN_PROGRESS' && canCountPermission && isAssignedStaff
  const history = historyQuery.data?.data ?? []
  const historyReady = historyQuery.isSuccess
  const canStart = check.recordType === 'SCHEDULE' && check.status === 'SCHEDULED' && canCountPermission && isAssignedStaff && historyReady && history.every((item) => item.status === 'CANCELLED')
  const snapshotTotal = check.lines.reduce((n, l) => n + l.snapshotQty, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${check.recordType === 'SCHEDULE' ? 'Lịch' : 'Phiếu'} kiểm kê ${check.checkCode}`}
        description={check.recordType === 'SCHEDULE' ? 'Lịch phân công kiểm kê. Hàng chỉ khóa khi nhân viên tạo phiếu và bắt đầu kiểm.' : 'Phiếu kiểm kê theo lịch phân công.'}
        breadcrumbs={[{ label: 'Kiểm kê hàng hóa', to: '/inventory-checks' }, { label: check.checkCode }]}
        actions={
          <div className="flex items-center gap-2">
            <InventoryCheckStatusBadge status={check.status} recordType={check.recordType} />
            {canStart && <Button size="sm" onClick={() => setStartOpen(true)}>Lập phiếu</Button>}
            {check.recordType === 'SCHEDULE' && check.status === 'SCHEDULED' && canSchedule && historyReady && history.every((item) => item.status === 'CANCELLED') && <Button variant="secondary" size="sm" icon={<Pencil className="size-4" />} onClick={() => navigate(`/inventory-checks/${check.id}/edit`)}>Chỉnh sửa</Button>}
            <Button variant="secondary" size="sm" icon={<Printer className="size-4" aria-hidden="true" />} onClick={() => {
              if (!printDocument({
                title: 'Phiếu kiểm kê', code: check.checkCode,
                details: [['Loại', CHECK_TYPE_LABELS[check.checkType]], ['Trạng thái', CHECK_STATUS_LABELS[check.status]], ['Thời gian dự kiến', formatDateTime(check.scheduledAt ?? check.snapshotAt)], [check.recordType === 'SCHEDULE' ? 'Người lên lịch' : 'Người tạo phiếu', check.createdByName], ['Nhân viên kiểm', check.assignedToName], ['Hoàn tất lúc', check.submittedAt ? formatDateTime(check.submittedAt) : '—']],
                columns: ['SKU / Sản phẩm', 'Lô', 'HSD', 'Sổ sách', 'Thực tế', 'Chênh lệch', 'Ghi chú'],
                rows: check.lines.map((line) => [`${line.sku} / ${line.productName}`, check.checkType === 'WAREHOUSE' ? line.lotCode : '—', check.checkType === 'WAREHOUSE' ? formatDate(line.expDate) : '—', formatNumber(line.snapshotQty), line.countedQty === null ? '—' : formatNumber(line.countedQty), line.differenceQty === null ? '—' : `${line.differenceQty > 0 ? '+' : ''}${formatNumber(line.differenceQty)}`, line.note]),
                totals: [['Số dòng', check.lineCount], ['Tổng sổ sách', formatNumber(snapshotTotal)], ['Tổng chênh lệch', check.submittedAt ? `${check.totalDifference > 0 ? '+' : ''}${formatNumber(check.totalDifference)}` : '—']],
                notes: [['Phạm vi', check.scopeNote], ...(check.rejectReason ? [['Lý do từ chối', check.rejectReason] as [string, string]] : [])],
              })) toast.error('Không in được phiếu. Vui lòng thử lại.')
            }}>In phiếu</Button>
            {check.recordType === 'SCHEDULE' && check.status === 'SCHEDULED' && canSchedule && historyReady && history.every((item) => item.status === 'CANCELLED') && (
              <Button variant="danger" size="sm" icon={<Ban className="size-4" aria-hidden="true" />} onClick={() => setCancelOpen(true)}>
                Hủy lịch kiểm
              </Button>
            )}
          </div>
        }
      />

      {check.recordType === 'SCHEDULE' && (
        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="text-sm font-bold">Phiếu từ lịch này</h2>
          <p className="mt-2 text-sm text-muted">{check.checkType === 'DISPLAY' ? `${check.productIds?.length ?? 0} sản phẩm` : `${check.batchIds?.length ?? 0} lô`} được phân công. Lịch chưa chụp tồn và chưa khóa hàng.</p>
          {history.length === 0 ? <p className="mt-2 text-sm text-muted">Chưa có phiếu kiểm kê.</p> : <div className="mt-3 overflow-x-auto rounded-xl border border-line"><table className="w-full border-collapse text-left text-sm font-normal text-ink"><thead><tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted"><th className="whitespace-nowrap px-4 py-3">Mã phiếu</th><th className="whitespace-nowrap px-4 py-3">Thời gian bắt đầu</th><th className="whitespace-nowrap px-4 py-3">Nhân viên thực hiện</th><th className="whitespace-nowrap px-4 py-3">Trạng thái</th><th className="whitespace-nowrap px-4 py-3">Lý do hủy</th><th className="whitespace-nowrap px-4 py-3">Thao tác</th></tr></thead><tbody>{history.map((item) => <tr key={item.id} className="border-t border-line"><td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium">{item.checkCode}</td><td className="whitespace-nowrap px-4 py-3">{formatDateTime(item.snapshotAt)}</td><td className="whitespace-nowrap px-4 py-3">{item.assignedToName ?? '—'}</td><td className="whitespace-nowrap px-4 py-3"><InventoryCheckStatusBadge status={item.status} /></td><td className="whitespace-nowrap px-4 py-3">{item.cancelReason ?? '—'}</td><td className="whitespace-nowrap px-4 py-3"><button type="button" className="font-medium text-accent hover:underline" onClick={() => navigate(`/inventory-checks/${item.id}`)}>Xem chi tiết</button></td></tr>)}</tbody></table></div>}
        </section>
      )}
      {check.scheduleId && <button type="button" onClick={() => navigate(`/inventory-checks/${check.scheduleId}`)} className="text-sm text-accent underline">Xem lịch kiểm kê gốc</button>}
      {check.recordType === 'SCHEDULE' && check.status === 'IN_PROGRESS' && history.find((item) => item.status === 'IN_PROGRESS') && !canSchedule && <Button onClick={() => navigate(`/inventory-checks/${history.find((item) => item.status === 'IN_PROGRESS')?.id}`)}>Tiếp tục kiểm kê</Button>}

      <section className="rounded-2xl border border-line bg-white p-5">
        <h2 className="mb-4 text-sm font-bold text-ink">Thông tin lịch kiểm kê</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Info label="Loại kiểm kê" value={CHECK_TYPE_LABELS[check.checkType ?? 'WAREHOUSE']} />
          <Info label="Thời gian dự kiến" value={formatDateTime(check.scheduledAt ?? check.snapshotAt)} />
          <Info label={check.recordType === 'SCHEDULE' ? 'Người lên lịch' : 'Người tạo phiếu'} value={check.createdByName} />
          <Info label="Nhân viên kiểm" value={check.assignedToName ?? '—'} />
          <Info label="Hoàn tất lúc" value={formatDateTime(check.submittedAt)} />
        </dl>
        <p className="mt-4 text-sm text-muted">Phạm vi: {check.scopeNote ?? '—'}</p>
      </section>

      {check.status === 'IN_PROGRESS' && (
        <div className="flex gap-2 rounded-xl border border-info/30 bg-info-soft p-3 text-sm text-info">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {check.recordType === 'SCHEDULE'
              ? `Lịch kiểm kê đang được nhân viên ${check.assignedToName ?? 'kho'} thực hiện. Mở phiếu kiểm kê ở mục trên để xem hoặc tiếp tục nhập số lượng.`
              : counting
                ? `${check.lineCount} dòng đang kiểm. Vui lòng nhập số lượng thực tế và ghi chú, sau đó bấm Hoàn tất kiểm kê.`
                : `Phiếu đang được phân công cho nhân viên ${check.assignedToName ?? 'kho'} thực hiện kiểm kê (chụp tồn lúc ${formatDateTime(check.snapshotAt)}).`}
          </span>
        </div>
      )}

      {check.checkType === 'DISPLAY' && check.lines.some((line) => line.verifiedLots?.length) && check.status !== 'IN_PROGRESS' && (
        <section className="rounded-2xl border border-line bg-white p-4 text-sm">
          <h2 className="font-bold text-ink">Phân bổ chênh lệch theo lô đã xác minh</h2>
          {check.lines.filter((line) => line.verifiedLots?.length).map((line) => <div key={line.id} className="mt-2"><p className="font-semibold">{line.sku} · {line.productName}</p><p className="text-muted">{line.verifiedLots?.map((lot) => `Lô ${lot.lotCode ?? `#${lot.batchId}`}: ${lot.quantityChange > 0 ? '+' : ''}${lot.quantityChange}`).join(' · ')}</p></div>)}
        </section>
      )}
      {(check.status === 'COMPLETED' || check.status === 'APPROVED') && (
        <div className="rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-success">
          Kiểm kê đã hoàn tất. Tồn kho đã được tự động điều chỉnh theo số lượng thực tế.
        </div>
      )}
      {check.status === 'NO_DIFFERENCE' && (
        <div className="rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-success">
          Số đếm khớp sổ sách ở mọi lô, phiếu đã hoàn tất.
        </div>
      )}
      {check.status === 'REJECTED' && check.rejectReason && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
          <strong>Lý do từ chối:</strong> {check.rejectReason}
        </div>
      )}

      {check.status === 'WAITING_APPROVAL' && check.checkType === 'DISPLAY' && <div className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">Có chênh lệch hàng trưng bày. Cần xác minh lô trước khi duyệt điều chỉnh.</div>}

      {counting ? (
        <CheckCountingForm check={check} key={`${check.id}-${check.status}`} />
      ) : check.recordType !== 'SCHEDULE' ? (
        <section className="rounded-2xl border border-line bg-white">
          <h2 className="border-b border-line p-4 text-sm font-bold text-ink">Đối chiếu kết quả kiểm kê</h2>
          <DataTable caption={check.checkType === 'DISPLAY' ? 'Kết quả kiểm kê theo sản phẩm' : 'Kết quả kiểm kê từng lô'} columns={columns} rows={check.lines} rowKey={(l) => l.id} groupBy={(l) => l.productId} />
          <dl className="grid gap-4 border-t border-line p-4 text-sm sm:grid-cols-4">
            <Info label="Số dòng đã kiểm" value={`${check.lineCount} dòng`} />
            <Info label="Số dòng chênh lệch" value={check.submittedAt ? `${check.differenceLineCount} dòng` : '—'} />
            <Info label="Sổ sách" value={`${formatNumber(snapshotTotal)} sản phẩm`} />
            <Info label="Tổng chênh lệch" value={check.submittedAt ? `${check.totalDifference > 0 ? '+' : ''}${check.totalDifference} sản phẩm` : '—'} />
          </dl>
        </section>
      ) : null}

      <ConfirmDialog
        open={startOpen}
        title="Bắt đầu kiểm kê?"
        message="Xác nhận bắt đầu sẽ tạo mã CHK mới, chụp tồn hệ thống và khóa hàng tại vị trí kiểm kê."
        confirmLabel="Xác nhận bắt đầu"
        loading={start.isPending}
        onConfirm={() => start.mutate()}
        onCancel={() => setStartOpen(false)}
      />
      <ConfirmDialog
        open={cancelOpen}
        tone="danger"
        title="Hủy lịch kiểm kê?"
        message="Phiếu bị hủy sẽ không điều chỉnh tồn và các lô được mở khóa."
        confirmLabel="Hủy lịch kiểm"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  )
}
