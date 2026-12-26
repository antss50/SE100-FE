import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, FileClock, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUiStore } from '../../app/store'
import { useCan } from '../../app/usePermission'
import { Button, toast, useToastStore } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { ordersService } from '../../services/orders.service'
import { shiftsService } from '../../services/shifts.service'
import type { CartInput, OrderRecord, PosProduct } from '../../types/pos'
import { getErrorMessage } from '../../utils/error'
import { formatDateTime, settlementAmount } from '../../utils/format'
import { CartPanel } from './components/CartPanel'
import { CustomerPanel } from './components/CustomerPanel'
import { DraftsModal } from './components/DraftsModal'
import { PaymentPanel } from './components/PaymentPanel'
import { ProductSearchPanel } from './components/ProductSearchPanel'
import { ReceiptModal } from './components/ReceiptModal'
import { TransferPaymentModal } from './components/TransferPaymentModal'
import { usePosStore } from './pos-store'

/** POS-02, POS-03, CUS-04, PROM-03: màn thu ngân. Giá, khuyến mãi, lô FEFO do máy chủ tính; màn này chỉ giữ giỏ hàng nháp. */
export function PosPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const openShiftModal = useUiStore((s) => s.openShiftModal)
  const canOpenShift = useCan('POS_SHIFT_OPEN')
  const [showDrafts, setShowDrafts] = useState(false)
  const [receipt, setReceipt] = useState<OrderRecord | null>(null)
  const [waitingPayment, setWaitingPayment] = useState<OrderRecord | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const scanRef = useRef<HTMLInputElement | null>(null)
  const phoneRef = useRef<HTMLInputElement | null>(null)

  const items = usePosStore((s) => s.items)
  const customerId = usePosStore((s) => s.customerId)
  const voucherCode = usePosStore((s) => s.voucherCode)
  const pointsRequested = usePosStore((s) => s.pointsRequested)
  const exchangeReturnId = usePosStore((s) => s.exchangeReturnId)
  const draftId = usePosStore((s) => s.draftId)
  const addProduct = usePosStore((s) => s.addProduct)

  const shiftQuery = useQuery({ queryKey: queryKeys.shifts.current, queryFn: () => shiftsService.getCurrentShift() })
  const shift = shiftQuery.data?.data.shift ?? null
  const noShift = shiftQuery.isSuccess && !shift

  const cart: CartInput = useMemo(
    () => ({ items, customerId, voucherCode: voucherCode.trim() || null, pointsRequested, exchangeReturnId }),
    [items, customerId, voucherCode, pointsRequested, exchangeReturnId]
  )
  const quoteQuery = useQuery({
    queryKey: queryKeys.pos.quote(cart),
    queryFn: () => ordersService.quote(cart),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
    retry: false,
  })
  const quote = items.length > 0 && !quoteQuery.isError ? quoteQuery.data?.data : undefined
  const draftsCount = useQuery({ queryKey: queryKeys.pos.drafts, queryFn: () => ordersService.drafts() }).data?.data.length ?? 0

  const afterChange = () => {
    for (const key of [queryKeys.pos.all, queryKeys.shifts.all, queryKeys.orders.all, queryKeys.customers.all, queryKeys.stock.all]) {
      void queryClient.invalidateQueries({ queryKey: key })
    }
  }

  const complete = useMutation({
    mutationFn: () => {
      const s = usePosStore.getState()
      return ordersService.complete({
        ...cart,
        paymentMethod: s.paymentMethod,
        amountReceived: s.paymentMethod === 'CASH' ? Number(s.amountReceived) || 0 : null,
        draftId: s.draftId,
        pointsRequested: quote?.pointsUsed ?? cart.pointsRequested,
      })
    },
    onSuccess: (res) => {
      if (res.data.status === 'PENDING_PAYMENT') {
        setWaitingPayment(res.data)
        afterChange()
        return
      }
      setReceipt(res.data)
      queryClient.removeQueries({ queryKey: queryKeys.pos.quote(cart) })
      usePosStore.getState().reset()
      afterChange()
    },
    onError: (e) => {
      toast.error(getErrorMessage(e))
      afterChange()
    },
  })

  const saveDraft = useMutation({
    mutationFn: () => {
      const s = usePosStore.getState()
      return ordersService.saveDraft({ ...cart, amountReceived: s.paymentMethod === 'CASH' ? Number(s.amountReceived) || 0 : null, draftId })
    },
    onSuccess: (res) => {
      toast.success(`Đã lưu đơn nháp ${res.data.orderCode}`)
      usePosStore.getState().reset()
      afterChange()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const onAdd = useCallback(async (p: PosProduct): Promise<boolean> => {
    try {
      const response = await queryClient.fetchQuery({
        queryKey: queryKeys.pos.lots(p.id),
        queryFn: () => ordersService.posLots(p.id),
        staleTime: 0,
      })
      const displayQty = response.data.reduce((sum, lot) => sum + lot.displayQty, 0)
      const warehouseQty = response.data.reduce((sum, lot) => sum + lot.warehouseQty, 0)
      const existing = usePosStore.getState().items.find((item) => item.productId === p.id)
      const takeFromDisplay = existing?.takeFromDisplay ?? (displayQty > 0)
      const available = takeFromDisplay ? displayQty : warehouseQty
      if (available <= (existing?.quantity ?? 0)) {
        toast.error(existing
          ? `${p.productName}: không đủ hàng ${takeFromDisplay ? 'trên kệ' : 'trong kho'}. Hãy chủ động đổi vị trí lấy hàng hoặc giảm số lượng.`
          : `${p.productName}: không còn hàng khả dụng để bán.`)
        return false
      }
      addProduct(p.id, p.productName, 1, takeFromDisplay)
      return true
    } catch (error) {
      toast.error(getErrorMessage(error))
      return false
    }
  }, [addProduct, queryClient])

  const canComplete = !noShift && !quoteQuery.isFetching && items.length > 0 && Boolean(quote) && quote!.issues.length === 0
  const completeRef = useRef<() => void>(() => undefined)
  completeRef.current = () => {
    if (!canComplete || complete.isPending) return
    const s = usePosStore.getState()
    const effectiveDue = settlementAmount(quote?.amountDue ?? 0, s.paymentMethod)
    if (s.paymentMethod === 'CASH' && (Number(s.amountReceived) || 0) < effectiveDue) {
      toast.error('Khách đưa thiếu tiền, chưa thể hoàn tất')
      return
    }
    complete.mutate()
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const focusers: Record<string, () => void> = {
        F1: () => searchRef.current?.focus(),
        F2: () => scanRef.current?.focus(),
        F3: () => phoneRef.current?.focus(),
        F4: () => navigate('/returns'),
        F8: () => navigate('/shifts', { state: { closeShift: true } }),
        F9: () => completeRef.current(),
      }
      const action = focusers[e.key]
      if (!action) return
      e.preventDefault()
      action()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [navigate])

  // Thông báo mặc định ở góc phải dưới sẽ che nút hoàn tất và tổng tiền, nên ở POS chuyển sang trái.
  useEffect(() => {
    useToastStore.getState().setSide('left')
    return () => useToastStore.getState().setSide('right')
  }, [])

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-7rem)] lg:min-h-[38rem]">
      {noShift && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4" aria-hidden="true" />
            Chưa mở ca nên chưa thể lập đơn. Mở ca và nhập tiền đầu ca để bắt đầu bán hàng.
          </p>
          {canOpenShift && <Button onClick={openShiftModal}>Mở ca</Button>}
        </div>
      )}
      {exchangeReturnId !== null && (
        <p className="rounded-2xl border border-info/30 bg-info-soft p-3 text-sm text-info">
          Đơn mua hàng đổi: giá trị hàng trả được trừ vào đơn. Tổng hàng mới phải lớn hơn hoặc bằng giá trị hàng cũ; phần vượt khách nộp thêm.
        </p>
      )}
      {quoteQuery.isError && items.length > 0 && (
        <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-danger">
          {getErrorMessage(quoteQuery.error)}
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3">
            <div>
              <h1 className="text-lg font-bold text-ink">Màn hình thu ngân POS</h1>
              <p className="text-xs text-muted">
                {shift ? `Ca ${shift.shiftCode} · mở lúc ${formatDateTime(shift.openedAt)}` : 'Chưa mở ca làm việc'}
                {draftId !== null && ' · đang sửa đơn nháp'}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" icon={<Undo2 className="size-4" aria-hidden="true" />} onClick={() => navigate('/returns')}>
                Đổi trả (F4)
              </Button>
              <Button variant="secondary" size="sm" icon={<FileClock className="size-4" aria-hidden="true" />} onClick={() => setShowDrafts(true)}>
                Đơn nháp{draftsCount > 0 ? ` (${draftsCount})` : ''}
              </Button>
            </div>
          </div>
          <ProductSearchPanel searchRef={searchRef} scanRef={scanRef} disabled={noShift} onAdd={onAdd} />
        </div>

        {/* Cột đơn hàng: khách → giỏ (tự co giãn, cuộn riêng) → ưu đãi → thanh toán, gói trong một màn hình */}
        <div className="flex flex-col rounded-2xl border border-line bg-white lg:min-h-0 lg:overflow-y-auto">
          <CustomerPanel phoneRef={phoneRef} disabled={noShift} />
          <CartPanel quote={quote} updating={quoteQuery.isFetching} disabled={noShift} />
          <PaymentPanel
            quote={quote}
            quoting={quoteQuery.isFetching}
            disabled={noShift}
            completing={complete.isPending}
            savingDraft={saveDraft.isPending}
            onComplete={() => completeRef.current()}
            onSaveDraft={() => saveDraft.mutate()}
          />
        </div>
      </div>

      {showDrafts && <DraftsModal onClose={() => setShowDrafts(false)} />}
      {waitingPayment && (
        <TransferPaymentModal
          order={waitingPayment}
          onCompleted={(order) => {
            setWaitingPayment(null)
            setReceipt(order)
            usePosStore.getState().reset()
            afterChange()
          }}
          onCancelled={() => {
            setWaitingPayment(null)
            usePosStore.getState().reset()
            afterChange()
          }}
        />
      )}
      {receipt && <ReceiptModal order={receipt} onClose={() => setReceipt(null)} />}
    </div>
  )
}
