import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, Copy, Landmark, Loader2, TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'
import { Button, Modal, toast } from '../../../components/ui'
import { ordersService } from '../../../services/orders.service'
import type { OrderRecord } from '../../../types/pos'
import { getErrorMessage } from '../../../utils/error'
import { formatCurrency } from '../../../utils/format'

interface TransferPaymentModalProps {
  order: OrderRecord
  onCompleted: (order: OrderRecord) => void
  onCancelled: () => void
}

export function TransferPaymentModal({ order, onCompleted, onCancelled }: TransferPaymentModalProps) {
  const statusQuery = useQuery({
    queryKey: ['pos-payment', order.id],
    queryFn: () => ordersService.detail(order.id),
    refetchInterval: (query) => query.state.data?.data.order.status === 'PENDING_PAYMENT' ? 1500 : false,
    refetchOnWindowFocus: true,
    retry: true,
  })
  const current = statusQuery.data?.data.order ?? order
  const cancel = useMutation({
    mutationFn: () => ordersService.cancelPayment(order.id),
    onSuccess: () => {
      toast.success('Đã hủy đơn chờ thanh toán; tồn kho không bị trừ.')
      onCancelled()
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  useEffect(() => {
    if (current.status === 'COMPLETED') onCompleted(current)
    if (current.status === 'CANCELLED') onCancelled()
  }, [current, onCancelled, onCompleted])

  const payment = current.payment
  if (!payment) return null
  const mismatch = payment.status === 'AMOUNT_MISMATCH'
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(payment.code)
      toast.success('Đã chép nội dung chuyển khoản')
    } catch {
      toast.error('Không thể chép nội dung chuyển khoản')
    }
  }

  return (
    <Modal
      open
      title={payment.mode === 'sandbox' ? 'Thanh toán QR - Test Mode' : 'Thanh toán QR'}
      description="Đơn chỉ được hoàn tất sau khi webhook xác nhận đúng giao dịch và số tiền."
      onClose={() => undefined}
      busy
      size="sm"
      footer={
        <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
          Hủy đơn chờ thanh toán
        </Button>
      }
    >
      <div className="space-y-4 text-center">
        <div className={`rounded-xl p-3 text-left text-xs ${payment.mode === 'sandbox' ? 'bg-warning-soft text-warning' : 'bg-info-soft text-info'}`}>
          {payment.mode === 'sandbox'
            ? 'SePay Test Mode: không chuyển tiền thật. Hãy dùng “Gửi giao dịch thử” trên dashboard sandbox.'
            : 'Đang nhận giao dịch thật. Chỉ chuyển khoản đúng số tiền và nội dung bên dưới.'}
        </div>
        <img src={payment.qrUrl} alt="Mã QR chuyển khoản" className="mx-auto aspect-square w-64 max-w-full rounded-xl border border-line bg-white p-2" />
        <div>
          <p className="text-xs text-muted">Số tiền cần chuyển</p>
          <p className="text-2xl font-extrabold text-accent">{formatCurrency(payment.amount)}</p>
        </div>
        <button
          type="button"
          onClick={copyCode}
          className="flex w-full items-center justify-between rounded-xl border border-line bg-card px-3 py-2 text-left"
        >
          <span>
            <span className="block text-xs text-muted">Nội dung chuyển khoản</span>
            <span className="font-mono font-bold text-ink">{payment.code}</span>
          </span>
          <Copy className="size-4 text-muted" aria-hidden="true" />
        </button>
        {mismatch ? (
          <p className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-left text-sm font-semibold text-danger">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Giao dịch nhận được sai số tiền. Không dùng giao dịch đó để hoàn tất; hãy tạo giao dịch thử lại đúng số tiền.
          </p>
        ) : (
          <p className="flex items-center justify-center gap-2 text-sm font-semibold text-accent">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Đang chờ SePay xác nhận
          </p>
        )}
        <ol className="space-y-1 rounded-xl bg-card p-3 text-left text-xs text-ink-soft">
          <li className="flex gap-2"><Landmark className="mt-0.5 size-3.5" /> {payment.mode === 'sandbox' ? 'Mở giao dịch Test Mode trong SePay.' : 'Mở app ngân hàng và quét QR.'}</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3.5" /> {payment.mode === 'sandbox' ? 'Gửi giao dịch thử đúng số tiền và nội dung.' : 'Chuyển đúng số tiền và nội dung.'}</li>
          <li className="flex gap-2"><Loader2 className="mt-0.5 size-3.5" /> Webhook sẽ tự hoàn tất đơn trong vài giây.</li>
        </ol>
      </div>
    </Modal>
  )
}
