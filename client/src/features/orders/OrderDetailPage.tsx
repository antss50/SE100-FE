import { useQuery } from '@tanstack/react-query'
import { Lock, Printer, Undo2 } from 'lucide-react'
import { Fragment } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCan } from '../../app/usePermission'
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge, cn, groupRowsByKey, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { ordersService } from '../../services/orders.service'
import { settingsService } from '../../services/settings.service'
import { RETURN_REASON_LABELS } from '../../types/pos'
import { getErrorMessage } from '../../utils/error'
import { formatCurrency, formatDate, formatDateTime } from '../../utils/format'
import { buildReceiptHtml, printReceipt } from '../pos/receipt'
import { OrderStatusBadge, PaymentMethodLabel } from './order-ui'

/** POS-03: chi tiết đơn hàng. Chứng từ COMPLETED chỉ xem, không có nút sửa/xóa (luật 41). */
export function OrderDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const canReturn = useCan('POS_RETURN')
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.orders.detail(id),
    queryFn: () => ordersService.detail(id),
  })
  const store = useQuery({ queryKey: queryKeys.settings.store, queryFn: () => settingsService.store() }).data?.data

  if (isLoading) return <LoadingState />
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
  const { order, returns, returnedQuantities, shiftCode } = data.data
  const completed = order.status === 'COMPLETED'
  const due = order.totalAmount - order.exchangeCreditAmount

  const print = () => {
    if (!printReceipt(buildReceiptHtml(order, store))) {
      toast.error('Không in được hóa đơn. Đơn hàng không bị ảnh hưởng.')
    }
  }
  const summaryRow = (label: string, value: number, discount = false) =>
    (value !== 0 || !discount) && (
      <div className="flex justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-semibold">
          {discount ? '−' : ''}
          {formatCurrency(value)}
        </span>
      </div>
    )

  return (
    <div className="space-y-6">
      <PageHeader
        title={order.orderCode}
        description={completed ? `Hoàn tất lúc ${formatDateTime(order.completedAt)} · Ca ${shiftCode} · Thu ngân ${order.cashierName}` : `Tạo lúc ${formatDateTime(order.createdAt)}`}
        breadcrumbs={[{ label: 'Bán hàng & POS' }, { label: 'Lịch sử đơn hàng', to: '/orders' }, { label: order.orderCode }]}
        actions={
          completed && (
            <>
              <Button variant="secondary" icon={<Printer className="size-4" aria-hidden="true" />} onClick={print}>
                In lại hóa đơn
              </Button>
              {canReturn && (
                <Button icon={<Undo2 className="size-4" aria-hidden="true" />} onClick={() => navigate(`/returns/new?orderId=${order.id}`)}>
                  Trả / đổi hàng
                </Button>
              )}
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <OrderStatusBadge status={order.status} />
        {completed && (
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Lock className="size-3.5" aria-hidden="true" />
            Chứng từ đã hoàn tất không sửa, không xóa
          </span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="overflow-x-auto rounded-2xl border border-line bg-white">
          <h2 className="border-b border-line p-4 text-base font-bold text-ink">Chi tiết sản phẩm và lô hàng</h2>
          <table className="w-full border-collapse text-left text-sm font-normal text-ink">
            <caption className="sr-only">Dòng hàng của đơn</caption>
            <thead>
              <tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted">
                <th className="whitespace-nowrap px-4 py-3">Sản phẩm &amp; SKU</th>
                <th className="whitespace-nowrap px-4 py-3">Lô &amp; HSD</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">SL</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Đơn giá</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Giảm</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Thành tiền</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Đã trả</th>
              </tr>
            </thead>
            <tbody>
              {groupRowsByKey(order.lines, (l) => l.productId).map((group) => (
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
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-mono text-xs font-medium text-ink">
                          {l.lotCode} {l.lineType === 'GIFT' && <StatusBadge tone="success">Quà tặng</StatusBadge>}
                        </p>
                        <p className="text-xs text-muted">HSD {formatDate(l.expDate)}</p>
                        {l.stockLocation && (
                          <p className="text-xs text-muted">
                            Lấy từ {l.stockLocation === 'DISPLAY' ? 'kệ trưng bày' : l.stockLocation === 'WAREHOUSE' ? 'kho' : 'kho / kệ'} · Trước bán: kho {l.warehouseBefore ?? '—'}, kệ {l.displayBefore ?? '—'}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{l.quantity}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatCurrency(l.unitPrice)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-muted">
                        {l.lineDiscount + l.tierDiscount + l.orderDiscount + l.pointsDiscount > 0
                          ? `−${formatCurrency(l.lineDiscount + l.tierDiscount + l.orderDiscount + l.pointsDiscount)}`
                          : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">{formatCurrency(l.lineTotal)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {returnedQuantities[l.id] ?? 0}/{l.quantity}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {order.lines.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">
                    Đơn nháp chưa có dòng hàng chốt lô.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <aside className="space-y-4">
          <section className="space-y-2 rounded-2xl border border-line bg-white p-4">
            <h2 className="text-base font-bold text-ink">Tổng kết thanh toán</h2>
            {summaryRow('Giá niêm yết', order.subtotalAmount)}
            {summaryRow('T1 · Khuyến mãi dòng hàng', order.lineDiscountAmount, true)}
            {summaryRow('T2 · Hạng thẻ', order.tierDiscountAmount, true)}
            {summaryRow(`T3 · ${order.orderPromotionName ?? 'Giảm hóa đơn'}`, order.orderDiscountAmount, true)}
            {summaryRow(`T4 · ${order.pointsUsed} điểm`, order.pointsDiscountAmount, true)}
            {summaryRow('Tổng tiền hàng', order.lines.length > 0
              ? order.lines.reduce((sum, line) => sum + line.lineTotal, 0)
              : order.totalAmount - (order.roundingAdjustment ?? 0))}
            {order.exchangeCreditAmount > 0 && summaryRow('Trừ giá trị hàng đổi', order.exchangeCreditAmount, true)}
            {(order.roundingAdjustment ?? 0) !== 0 && summaryRow('Điều chỉnh làm tròn tiền mặt', order.roundingAdjustment ?? 0)}
            <div className="flex justify-between border-t border-line pt-3">
              <span className="font-bold">Tổng thanh toán</span>
              <span className="text-xl font-extrabold text-accent">{formatCurrency(due)}</span>
            </div>
            <p className="text-xs text-muted">Đã gồm VAT {formatCurrency(order.taxAmount)}</p>
            <p className="text-sm">
              Phương thức: <PaymentMethodLabel method={order.paymentMethod} />
              {order.amountReceived !== null && ` · khách đưa ${formatCurrency(order.amountReceived)}, thừa ${formatCurrency(order.changeDue ?? 0)}`}
            </p>
          </section>
          <section className="space-y-1 rounded-2xl border border-line bg-white p-4 text-sm">
            <h2 className="text-base font-bold text-ink">Khách hàng</h2>
            {order.customerName ? (
              <>
                <p className="font-semibold">{order.customerName}</p>
                <p className="text-muted">{order.customerPhone}</p>
                <p className="text-muted">Điểm tích đơn này: {order.pointsEarned} · đã dùng {order.pointsUsed}</p>
              </>
            ) : (
              <p className="text-muted">Khách vãng lai</p>
            )}
          </section>
          <section className="space-y-2 rounded-2xl border border-line bg-white p-4 text-sm">
            <h2 className="text-base font-bold text-ink">Phiếu đổi trả</h2>
            {returns.length === 0 ? (
              <p className="text-muted">Chưa có phiếu trả hoặc đổi cho đơn này.</p>
            ) : (
              returns.map((r) => (
                <p key={r.id}>
                  <span className="font-mono font-semibold">{r.returnCode}</span> · {RETURN_REASON_LABELS[r.returnReason]} · {formatCurrency(r.totalRefundAmount)}
                </p>
              ))
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
