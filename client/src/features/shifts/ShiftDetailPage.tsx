import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Printer, Search, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCan } from '../../app/usePermission'
import { Button, ConfirmDialog, DataTable, ErrorState, LoadingState, PageHeader, StatusBadge, toast, type Column } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { shiftsService } from '../../services/shifts.service'
import { PAYMENT_METHOD_LABELS, RETURN_REASON_LABELS, type OrderListItem, type OrderStatus, type PaymentMethod, type ReturnListItem, type ReturnReason } from '../../types/pos'
import { getErrorMessage } from '../../utils/error'
import { formatCurrency, formatDateTime } from '../../utils/format'
import { printDocument } from '../../utils/print-document'
import { OrderStatusBadge, PaymentMethodLabel, customerLabel } from '../orders/order-ui'
import { OrderTimeFilter } from '../orders/OrderTimeFilter'
import { createInitialTimeFilter, resolveTimeRange, type TimeFilterState } from '../orders/order-time-filter'
import { CashFormula, DifferenceBadge, PaymentBreakdown } from './shift-ui'

function matchesDateRange(timestamp: string, fromDate: string, toDate: string): boolean {
  const day = timestamp.slice(0, 10)
  return (!fromDate || day >= fromDate) && (!toDate || day <= toDate)
}

/** POS-05: chi tiết ca / biên bản chốt ca và kiểm quỹ. */
export function ShiftDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canConfirm = useCan('POS_SHIFT_HANDOVER_CONFIRM')
  const [confirming, setConfirming] = useState(false)
  const [orderKeyword, setOrderKeyword] = useState('')
  const [orderStatus, setOrderStatus] = useState<OrderStatus | 'ALL'>('ALL')
  const [orderMethod, setOrderMethod] = useState<PaymentMethod | 'ALL'>('ALL')
  const [orderTimeFilter, setOrderTimeFilter] = useState<TimeFilterState>(() => createInitialTimeFilter())
  const [returnKeyword, setReturnKeyword] = useState('')
  const [returnReason, setReturnReason] = useState<ReturnReason | 'ALL'>('ALL')
  const [returnTimeFilter, setReturnTimeFilter] = useState<TimeFilterState>(() => createInitialTimeFilter())

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.shifts.detail(id),
    queryFn: () => shiftsService.detail(id),
  })

  const handover = useMutation({
    mutationFn: () => shiftsService.confirmHandover(Number(id)),
    onSuccess: (res) => {
      toast.success(res.message ?? 'Đã xác nhận bàn giao ca')
      void queryClient.invalidateQueries({ queryKey: queryKeys.shifts.all })
      setConfirming(false)
    },
    onError: (e) => {
      toast.error(getErrorMessage(e))
      setConfirming(false)
    },
  })

  if (isLoading) return <LoadingState />
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
  const { shift, summary, orders, returns } = data.data
  const closed = shift.status === 'CLOSED'
  const orderRange = resolveTimeRange(orderTimeFilter)
  const returnRange = resolveTimeRange(returnTimeFilter)
  const orderSearch = orderKeyword.trim().toLowerCase()
  const returnSearch = returnKeyword.trim().toLowerCase()
  const filteredOrders = orders.filter((o) =>
    (!orderSearch || [o.orderCode, o.customerName ?? '', o.customerPhone ?? ''].some((value) => value.toLowerCase().includes(orderSearch))) &&
    (orderStatus === 'ALL' || o.status === orderStatus) &&
    (orderMethod === 'ALL' || o.paymentMethod === orderMethod) &&
    matchesDateRange(o.completedAt ?? o.createdAt, orderRange.fromDate, orderRange.toDate)
  )
  const filteredReturns = returns.filter((r) =>
    (!returnSearch || [r.returnCode, r.originalOrderCode].some((value) => value.toLowerCase().includes(returnSearch))) &&
    (returnReason === 'ALL' || r.returnReason === returnReason) &&
    matchesDateRange(r.createdAt, returnRange.fromDate, returnRange.toDate)
  )

  const orderColumns: Column<OrderListItem>[] = [
    { key: 'code', header: 'Mã hóa đơn', render: (o) => <span className="font-mono text-sm font-semibold">{o.orderCode}</span> },
    { key: 'time', header: 'Thời gian', render: (o) => formatDateTime(o.completedAt ?? o.createdAt) },
    { key: 'customer', header: 'Khách hàng', render: (o) => customerLabel(o) },
    { key: 'method', header: 'Phương thức', render: (o) => <PaymentMethodLabel method={o.paymentMethod} /> },
    { key: 'total', header: 'Giá trị đơn', align: 'right', render: (o) => formatCurrency(o.totalAmount) },
    { key: 'status', header: 'Trạng thái', render: (o) => <OrderStatusBadge status={o.status} /> },
  ]
  const returnColumns: Column<ReturnListItem>[] = [
    { key: 'code', header: 'Mã phiếu trả', render: (r) => <span className="font-mono text-sm font-semibold">{r.returnCode}</span> },
    { key: 'time', header: 'Thời gian', render: (r) => formatDateTime(r.createdAt) },
    { key: 'order', header: 'Hóa đơn gốc', render: (r) => r.originalOrderCode },
    { key: 'reason', header: 'Lý do', render: (r) => RETURN_REASON_LABELS[r.returnReason] },
    { key: 'method', header: 'Hình thức', render: (r) => (r.refundMethod === 'CASH' ? 'Tiền mặt' : r.refundMethod === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Đổi hàng') },
    { key: 'amount', header: 'Giá trị', align: 'right', render: (r) => formatCurrency(r.totalRefundAmount) },
  ]
  const selectClass = 'rounded-xl border border-line bg-white px-3 py-2 text-sm'
  const searchClass = 'w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15'

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Biên bản ${shift.shiftCode}`}
        description={closed ? 'Ca đã chốt sổ, không phát sinh thêm chứng từ.' : 'Ca đang mở, số liệu cập nhật theo đơn hàng.'}
        breadcrumbs={[{ label: 'Bán hàng & POS' }, { label: 'Quản lý ca', to: '/shifts' }, { label: shift.shiftCode }]}
        actions={
          <>
            <Button variant="secondary" icon={<Printer className="size-4" aria-hidden="true" />} onClick={() => {
              if (!printDocument({
                title: 'Biên bản ca bán hàng', code: shift.shiftCode,
                details: [['Thu ngân', shift.cashierName], ['Mở ca', formatDateTime(shift.openedAt)], ['Đóng ca', shift.closedAt ? formatDateTime(shift.closedAt) : 'Đang mở'], ['Trạng thái', closed ? 'Đã chốt sổ' : 'Đang mở'], ['Người xác nhận bàn giao', shift.handoverConfirmedByName]],
                columns: ['Nội dung', 'Số lượng', 'Giá trị'],
                rows: [['Đơn hoàn tất', summary.orderCount, formatCurrency(summary.totalSales)], ['Phiếu đổi trả', summary.returnCount, formatCurrency(summary.totalRefunded)], ['Tiền mặt đầu ca', '—', formatCurrency(shift.openingCash)], ['Tiền mặt dự kiến', '—', formatCurrency(shift.expectedCash ?? summary.expectedCash)], ['Tiền mặt thực tế', '—', shift.actualCash === null ? '—' : formatCurrency(shift.actualCash)]],
                totals: [['Chênh lệch tiền mặt', shift.differenceAmount === null ? '—' : formatCurrency(shift.differenceAmount)]],
                notes: [['Giải trình', shift.note]],
              })) toast.error('Không in được biên bản. Vui lòng thử lại.')
            }}>In biên bản</Button>
            {canConfirm && closed && shift.handoverConfirmedBy === null && (
            <Button icon={<ShieldCheck className="size-4" aria-hidden="true" />} onClick={() => setConfirming(true)}>
              Xác nhận bàn giao ca
            </Button>
            )}
          </>
        }
      />

      <section className="grid gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-3">
        <div>
          <p className="text-xs font-semibold text-muted">Thu ngân chịu trách nhiệm</p>
          <p className="mt-1 font-semibold text-ink">{shift.cashierName}</p>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted">Thời gian ca</p>
          <p className="mt-1 text-sm">
            {formatDateTime(shift.openedAt)} {shift.closedAt ? `→ ${formatDateTime(shift.closedAt)}` : '(đang mở)'}
          </p>
        </div>
        <div className="flex items-start gap-2">
          <Lock className="mt-1 size-4 text-muted" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-muted">Trạng thái</p>
            <div className="mt-1 flex flex-wrap gap-2">
              <StatusBadge tone={closed ? 'neutral' : 'success'}>{closed ? 'Đã chốt sổ' : 'Đang mở'}</StatusBadge>
              {closed && (
                <StatusBadge tone={shift.handoverConfirmedBy !== null ? 'success' : 'warning'}>
                  {shift.handoverConfirmedBy !== null ? `Đã bàn giao (${shift.handoverConfirmedByName})` : 'Chờ quản lý xác nhận bàn giao'}
                </StatusBadge>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">1. Đối soát quỹ tiền mặt</h2>
          {closed && <DifferenceBadge amount={shift.differenceAmount} />}
        </div>
        <CashFormula openingCash={shift.openingCash} summary={summary} />
        {closed && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line p-4">
              <p className="text-xs font-semibold text-muted">Dự kiến trong két (sổ sách)</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(shift.expectedCash)}</p>
            </div>
            <div className="rounded-xl border border-line p-4">
              <p className="text-xs font-semibold text-muted">Thực tế kiểm đếm</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(shift.actualCash)}</p>
            </div>
            <div className="rounded-xl border border-line p-4">
              <p className="text-xs font-semibold text-muted">Chênh lệch</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(shift.differenceAmount)}</p>
            </div>
          </div>
        )}
      </section>

      {closed && (
        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="text-lg font-bold text-ink">2. Giải trình chênh lệch</h2>
          <p className="mt-2 text-sm text-ink-soft">{shift.note ?? 'Không có giải trình (tiền khớp).'}</p>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-line bg-white p-5">
        <h2 className="text-lg font-bold text-ink">3. Cơ cấu doanh thu theo phương thức thanh toán</h2>
        <PaymentBreakdown summary={summary} />
      </section>

      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line p-5 text-lg font-bold text-ink">4. Giao dịch trong ca ({filteredOrders.length}{filteredOrders.length !== orders.length ? `/${orders.length}` : ''})</h2>
        <div className="flex flex-col gap-3 border-b border-line p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-64 flex-1">
              <span className="sr-only">Tìm giao dịch trong ca</span>
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input value={orderKeyword} onChange={(e) => setOrderKeyword(e.target.value)} placeholder="Tìm theo mã hóa đơn, SĐT hoặc tên khách..." className={searchClass} />
            </label>
            <label>
              <span className="sr-only">Lọc trạng thái giao dịch trong ca</span>
              <select value={orderStatus} onChange={(e) => setOrderStatus(e.target.value as OrderStatus | 'ALL')} className={selectClass}>
                <option value="ALL">Mọi trạng thái</option>
                <option value="COMPLETED">Hoàn tất</option>
                <option value="DRAFT">Đơn nháp</option>
                <option value="CANCELLED">Đã hủy</option>
              </select>
            </label>
            <label>
              <span className="sr-only">Lọc phương thức giao dịch trong ca</span>
              <select value={orderMethod} onChange={(e) => setOrderMethod(e.target.value as PaymentMethod | 'ALL')} className={selectClass}>
                <option value="ALL">Mọi phương thức</option>
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                  <option key={method} value={method}>{PAYMENT_METHOD_LABELS[method]}</option>
                ))}
              </select>
            </label>
          </div>
          <OrderTimeFilter ariaLabel="Lọc thời gian giao dịch trong ca" value={orderTimeFilter} onChange={setOrderTimeFilter} onReset={() => setOrderTimeFilter(createInitialTimeFilter())} />
        </div>
        <DataTable
          caption="Giao dịch trong ca"
          columns={orderColumns}
          rows={filteredOrders}
          rowKey={(o) => o.id}
          emptyTitle={orders.length ? 'Không có giao dịch phù hợp' : 'Ca chưa có đơn hàng'}
          onRowClick={(o) => navigate(`/orders/${o.id}`)}
        />
      </section>

      <section className="rounded-2xl border border-line bg-white">
        <h2 className="border-b border-line p-5 text-lg font-bold text-ink">5. Phiếu đổi trả trong ca ({filteredReturns.length}{filteredReturns.length !== returns.length ? `/${returns.length}` : ''})</h2>
        <div className="flex flex-col gap-3 border-b border-line p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-64 flex-1">
              <span className="sr-only">Tìm phiếu đổi trả trong ca</span>
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input value={returnKeyword} onChange={(e) => setReturnKeyword(e.target.value)} placeholder="Tìm theo mã phiếu hoặc mã hóa đơn..." className={searchClass} />
            </label>
            <label>
              <span className="sr-only">Lọc lý do phiếu đổi trả trong ca</span>
              <select value={returnReason} onChange={(e) => setReturnReason(e.target.value as ReturnReason | 'ALL')} className={selectClass}>
                <option value="ALL">Mọi lý do</option>
                <option value="DEFECTIVE">{RETURN_REASON_LABELS.DEFECTIVE}</option>
                <option value="CHANGE_OF_MIND">{RETURN_REASON_LABELS.CHANGE_OF_MIND}</option>
              </select>
            </label>
          </div>
          <OrderTimeFilter ariaLabel="Lọc thời gian phiếu đổi trả trong ca" value={returnTimeFilter} onChange={setReturnTimeFilter} onReset={() => setReturnTimeFilter(createInitialTimeFilter())} />
        </div>
        <DataTable
          caption="Phiếu trả trong ca"
          columns={returnColumns}
          rows={filteredReturns}
          rowKey={(r) => r.id}
          emptyTitle={returns.length ? 'Không có phiếu đổi trả phù hợp' : 'Ca chưa có phiếu đổi trả'}
          onRowClick={(r) => navigate(`/returns/${r.id}`)}
        />
      </section>

      <ConfirmDialog
        open={confirming}
        title="Xác nhận bàn giao ca?"
        message={`Bạn xác nhận đã nhận bàn giao tiền và chứng từ của ca ${shift.shiftCode}.`}
        confirmLabel="Xác nhận bàn giao"
        loading={handover.isPending}
        onConfirm={() => handover.mutate()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}
