import { useQuery } from '@tanstack/react-query'
import { Lock, Printer } from 'lucide-react'
import { Fragment } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge, cn, groupRowsByKey, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { returnsService } from '../../services/returns.service'
import { RETURN_REASON_LABELS } from '../../types/pos'
import { getErrorMessage } from '../../utils/error'
import { formatCurrency, formatDateTime } from '../../utils/format'
import { printDocument } from '../../utils/print-document'
import { REFUND_METHOD_LABELS } from './ReturnsListPage'

/** POS-04: chi tiết phiếu trả. Phiếu đã hoàn tất không sửa, không xóa (luật 41). */
export function ReturnDetailPage() {
  const { id = '' } = useParams()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.returns.detail(id),
    queryFn: () => returnsService.detail(id),
  })
  if (isLoading) return <LoadingState />
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
  const r = data.data

  return (
    <div className="space-y-6">
      <PageHeader
        title={r.returnCode}
        description={`Lập lúc ${formatDateTime(r.createdAt)} bởi ${r.processedByName}`}
        breadcrumbs={[{ label: 'Bán hàng & POS' }, { label: 'Đổi trả hàng', to: '/returns' }, { label: r.returnCode }]}
        actions={<Button variant="secondary" icon={<Printer className="size-4" aria-hidden="true" />} onClick={() => {
          if (!printDocument({
            title: 'Phiếu đổi trả', code: r.returnCode,
            details: [['Trạng thái', r.status === 'COMPLETED' ? 'Hoàn tất' : 'Đã hủy'], ['Ngày lập', formatDateTime(r.createdAt)], ['Người xử lý', r.processedByName], ['Hóa đơn gốc', r.originalOrderCode], ['Lý do', RETURN_REASON_LABELS[r.returnReason]], ['Hình thức', REFUND_METHOD_LABELS[r.refundMethod]]],
            columns: ['Sản phẩm', 'Lô', 'Loại dòng', 'SL', 'Tình trạng', 'Tiền'],
            rows: r.lines.map((line) => [line.productName, line.lotCode, line.lineKind === 'RETURN' ? 'Nhận hàng về' : 'Trừ giá trị quà', line.quantity, line.lineKind === 'RETURN' ? (line.itemCondition === 'INTACT' ? 'Còn nguyên seal' : 'Đã mở / hư hỏng') : '—', formatCurrency(line.refundAmount)]),
            totals: [[r.refundMethod === 'EXCHANGE' ? 'Giá trị quy đổi' : 'Tiền hoàn', formatCurrency(r.totalRefundAmount)], ['Điểm thu hồi', r.pointsRevoked]],
            notes: [['Ghi chú', r.returnNote], ...(r.roundingAdjustment ? [['Điều chỉnh làm tròn', formatCurrency(r.roundingAdjustment)] as [string, string]] : []), ...(r.exchangeOrderCode ? [['Đơn mua hàng đổi', r.exchangeOrderCode] as [string, string]] : [])],
          })) toast.error('Không in được phiếu. Vui lòng thử lại.')
        }}>In phiếu</Button>}
      />
      <p className="inline-flex items-center gap-1 text-xs text-muted">
        <Lock className="size-3.5" aria-hidden="true" />
        Chứng từ đã hoàn tất không sửa, không xóa
      </p>
      <section className="grid gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-4">
        <div>
          <p className="text-xs font-semibold text-muted">Hóa đơn gốc</p>
          <Link to={`/orders/${r.originalOrderId}`} className="font-mono font-bold text-accent hover:underline">
            {r.originalOrderCode}
          </Link>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted">Lý do</p>
          <p>{RETURN_REASON_LABELS[r.returnReason]}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted">Hình thức</p>
          <StatusBadge tone={r.refundMethod === 'EXCHANGE' ? 'info' : 'accent'}>{REFUND_METHOD_LABELS[r.refundMethod]}</StatusBadge>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted">{r.refundMethod === 'EXCHANGE' ? 'Giá trị quy đổi' : 'Tiền hoàn'}</p>
          <p className="text-xl font-extrabold text-accent">{formatCurrency(r.totalRefundAmount)}</p>
        </div>
      </section>
      {(r.roundingAdjustment ?? 0) !== 0 && (
        <p className="text-sm text-muted">Điều chỉnh làm tròn tiền mặt: {formatCurrency(r.roundingAdjustment ?? 0)}</p>
      )}
      {r.returnNote && <p className="rounded-2xl border border-line bg-white p-4 text-sm">Ghi chú: {r.returnNote}</p>}
      <section className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full border-collapse text-left text-sm font-normal text-ink">
          <caption className="sr-only">Dòng hàng của phiếu trả</caption>
          <thead>
            <tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted">
              <th className="whitespace-nowrap px-4 py-3">Sản phẩm &amp; SKU</th>
              <th className="whitespace-nowrap px-4 py-3">Mã lô</th>
              <th className="whitespace-nowrap px-4 py-3">Loại dòng</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">SL</th>
              <th className="whitespace-nowrap px-4 py-3">Tình trạng</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">Tiền</th>
            </tr>
          </thead>
          <tbody>
            {groupRowsByKey(r.lines, (l) => l.productId).map((group) => (
              <Fragment key={group[0].productId}>
                {group.map((l, pos) => (
                  <tr key={l.id} className="border-t border-line align-top">
                    {pos === 0 && (
                      <td
                        rowSpan={group.length > 1 ? group.length : undefined}
                        className={cn('whitespace-nowrap px-4 py-3 align-top', group.length > 1 && 'border-r border-line/60')}
                      >
                        <p className="font-medium text-ink">{l.productName}</p>
                        <p className="font-mono text-xs text-muted">{l.sku}</p>
                        {group.length > 1 && (
                          <span className="mt-1 inline-block rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                            {group.length} lô
                          </span>
                        )}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium">{l.lotCode}</td>
                    <td className="whitespace-nowrap px-4 py-3">{l.lineKind === 'RETURN' ? 'Nhận hàng về' : 'Trừ giá trị quà'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{l.quantity}</td>
                    <td className="whitespace-nowrap px-4 py-3">{l.lineKind === 'RETURN' ? (l.itemCondition === 'INTACT' ? 'Còn nguyên seal' : 'Đã mở / hư hỏng') : '—'}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums ${l.refundAmount < 0 ? 'text-danger' : ''}`}>{formatCurrency(l.refundAmount)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-sm text-muted">
        Điểm thu hồi: {r.pointsRevoked}.
        {r.exchangeOrderCode ? ` Đã mua hàng đổi ở đơn ${r.exchangeOrderCode}.` : r.refundMethod === 'EXCHANGE' ? ' Chưa lập đơn mua hàng đổi.' : ''}
      </p>
    </div>
  )
}
