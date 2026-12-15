import { useQuery } from '@tanstack/react-query'
import { Eye, Plus, Printer } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCan } from '../../app/usePermission'
import { Button, DataTable, ErrorState, LoadingState, PageHeader, Pagination, toast, type Column } from '../../components/ui'
import { transfersService } from '../../services/transfers.service'
import type { StockTransfer, StockTransferLine, TransferDirection } from '../../types/stock'
import { getErrorMessage } from '../../utils/error'
import { formatDate, formatDateTime, formatNumber } from '../../utils/format'
import { printDocument } from '../../utils/print-document'

const labels: Record<TransferDirection, string> = {
  WAREHOUSE_TO_DISPLAY: 'Kho ra kệ trưng bày',
  DISPLAY_TO_WAREHOUSE: 'Kệ trưng bày về kho',
}
const inputClass = 'w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent'

export function TransfersPage() {
  const navigate = useNavigate()
  const canCreate = useCan('STOCK_TRANSFER_CREATE')
  const [keyword, setKeyword] = useState('')
  const [direction, setDirection] = useState<TransferDirection | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const params = { keyword, direction, page, pageSize: 10 }
  const list = useQuery({ queryKey: ['stock', 'transfers', params], queryFn: () => transfersService.list(params) })
  const columns: Column<StockTransfer>[] = [
    { key: 'code', header: 'Mã phiếu', render: (transfer) => <span className="font-mono font-semibold">{transfer.transferCode}</span> },
    { key: 'date', header: 'Thời gian', render: (transfer) => formatDateTime(transfer.createdAt) },
    { key: 'direction', header: 'Hướng điều chuyển', render: (transfer) => labels[transfer.direction] },
    { key: 'products', header: 'Số mặt hàng', align: 'right', render: (transfer) => formatNumber(transfer.productCount ?? new Set(transfer.lines?.map((line) => line.productId)).size) },
    { key: 'quantity', header: 'Tổng SL điều chuyển', align: 'right', render: (transfer) => formatNumber(transfer.totalQuantity ?? transfer.lines?.reduce((sum, line) => sum + line.quantity, 0) ?? transfer.quantity ?? 0) },
    { key: 'by', header: 'Người lập', render: (transfer) => transfer.createdByName },
    { key: 'action', header: 'Thao tác', render: (transfer) => <Button variant="secondary" size="sm" icon={<Eye className="size-4" aria-hidden="true" />} onClick={() => navigate(`/transfers/${transfer.id}`)}>Xem chi tiết</Button> },
  ]

  return <div className="space-y-6">
    <PageHeader title="Phiếu điều chuyển hàng" description="Theo dõi hàng đi giữa kho và khu vực trưng bày."
      breadcrumbs={[{ label: 'Kho & hàng hóa' }, { label: 'Điều chuyển hàng' }]}
      actions={canCreate && <Button icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => navigate('/transfers/new')}>Lập phiếu điều chuyển</Button>} />
    <div className="rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap gap-3 border-b border-line p-4">
        <input className={`${inputClass} max-w-md`} aria-label="Tìm phiếu điều chuyển" placeholder="Tìm mã phiếu, sản phẩm hoặc lô..." value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1) }} />
        <select className={`${inputClass} max-w-xs`} aria-label="Lọc hướng điều chuyển" value={direction} onChange={(event) => { setDirection(event.target.value as TransferDirection | 'ALL'); setPage(1) }}>
          <option value="ALL">Mọi hướng điều chuyển</option>
          <option value="WAREHOUSE_TO_DISPLAY">Kho ra kệ</option>
          <option value="DISPLAY_TO_WAREHOUSE">Kệ về kho</option>
        </select>
      </div>
      <DataTable caption="Danh sách phiếu điều chuyển" columns={columns} rows={list.data?.data.items}
        rowKey={(transfer) => transfer.id} loading={list.isLoading}
        error={list.error ? getErrorMessage(list.error) : null} onRetry={() => void list.refetch()}
        emptyTitle="Chưa có phiếu điều chuyển" onRowClick={(transfer) => navigate(`/transfers/${transfer.id}`)} />
      {list.data && <div className="border-t border-line p-4"><Pagination page={list.data.data.page} pageSize={list.data.data.pageSize} totalItems={list.data.data.totalItems} onPageChange={setPage} unit="phiếu" /></div>}
    </div>
  </div>
}

export function TransferDetailPage() {
  const navigate = useNavigate()
  const { transferId = '' } = useParams()
  const detail = useQuery({ queryKey: ['stock', 'transfer', transferId], queryFn: () => transfersService.get(transferId) })
  if (detail.isLoading) return <LoadingState />
  if (detail.error || !detail.data) return <ErrorState message={getErrorMessage(detail.error)} onRetry={() => void detail.refetch()} />
  const transfer = detail.data.data
  const lines = transfer.lines ?? []
  const columns: Column<StockTransferLine>[] = [
    { key: 'index', header: 'STT', render: (_line, index) => index + 1 },
    {
      key: 'product',
      header: 'Sản phẩm & SKU',
      mergeByGroup: true,
      render: (line) => (
        <div>
          <p className="font-medium">{line.productName}</p>
          <p className="font-mono text-xs text-muted">{line.sku}</p>
        </div>
      ),
      renderMerged: (line, count) => (
        <div>
          <p className="font-medium">{line.productName}</p>
          <p className="font-mono text-xs text-muted">{line.sku}</p>
          {count > 1 && (
            <span className="mt-1 inline-block rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
              {count} lô
            </span>
          )}
        </div>
      ),
    },
    { key: 'lot', header: 'Mã lô', render: (line) => <span className="font-mono text-xs font-medium">{line.lotCode}</span> },
    { key: 'exp', header: 'Hạn sử dụng', render: (line) => formatDate(line.expDate) },
    { key: 'quantity', header: 'SL điều chuyển', align: 'right', render: (line) => formatNumber(line.quantity) },
    { key: 'warehouse', header: 'Kho trước → sau', align: 'right', render: (line) => `${formatNumber(line.warehouseBefore)} → ${formatNumber(line.warehouseAfter)}` },
    { key: 'display', header: 'Kệ trước → sau', align: 'right', render: (line) => `${formatNumber(line.displayBefore)} → ${formatNumber(line.displayAfter)}` },
  ]
  const print = () => {
    const success = printDocument({
      title: 'Phiếu điều chuyển hàng', code: transfer.transferCode,
      details: [['Hướng điều chuyển', labels[transfer.direction]], ['Người lập', transfer.createdByName], ['Thời gian', formatDateTime(transfer.createdAt)], ['Ghi chú', transfer.note ?? '—']],
      columns: ['Sản phẩm / SKU', 'Lô', 'HSD', 'SL', 'Kho trước → sau', 'Kệ trước → sau'],
      rows: lines.map((line) => [`${line.productName} / ${line.sku}`, line.lotCode, formatDate(line.expDate), formatNumber(line.quantity), `${line.warehouseBefore} → ${line.warehouseAfter}`, `${line.displayBefore} → ${line.displayAfter}`]),
    })
    if (!success) toast.error('Không in được phiếu. Vui lòng thử lại.')
  }

  return <div className="space-y-6">
    <PageHeader title={`Phiếu điều chuyển ${transfer.transferCode}`} description={labels[transfer.direction]}
      breadcrumbs={[{ label: 'Điều chuyển hàng', to: '/transfers' }, { label: transfer.transferCode }]}
      actions={<div className="flex gap-2"><Button variant="secondary" icon={<Printer className="size-4" aria-hidden="true" />} onClick={print}>In phiếu</Button><Button variant="secondary" onClick={() => navigate('/transfers')}>Danh sách phiếu</Button></div>} />
    <section className="rounded-2xl border border-line bg-white p-5 text-sm">
      <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-muted">Mã phiếu</dt><dd className="font-mono font-semibold">{transfer.transferCode}</dd></div>
        <div><dt className="text-muted">Thời gian</dt><dd className="font-semibold">{formatDateTime(transfer.createdAt)}</dd></div>
        <div><dt className="text-muted">Người lập</dt><dd className="font-semibold">{transfer.createdByName}</dd></div>
        <div><dt className="text-muted">Hướng điều chuyển</dt><dd className="font-semibold">{labels[transfer.direction]}</dd></div>
        <div><dt className="text-muted">Số mặt hàng / tổng số lượng</dt><dd className="font-semibold">{transfer.productCount ?? new Set(lines.map((line) => line.productId)).size} / {formatNumber(transfer.totalQuantity ?? lines.reduce((sum, line) => sum + line.quantity, 0))}</dd></div>
        <div><dt className="text-muted">Ghi chú</dt><dd className="font-semibold">{transfer.note || '—'}</dd></div>
      </dl>
    </section>
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <h2 className="border-b border-line p-4 text-sm font-bold text-ink">Danh sách hàng và lô điều chuyển</h2>
      <DataTable caption="Chi tiết phiếu điều chuyển" columns={columns} rows={lines} rowKey={(line) => line.batchId} groupBy={(line) => line.productId} />
    </section>
    <p className="rounded-xl border border-info/30 bg-info-soft p-3 text-sm text-info">Tổng tồn từng lô không đổi sau điều chuyển.</p>
  </div>
}
