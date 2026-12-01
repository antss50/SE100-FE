import { create } from 'zustand'
import type { CartInput, CartItemInput, PaymentMethod } from '../../types/pos'

/** Giỏ hàng nháp phía client (CLAUDE.md mục 4: Zustand chỉ cho state client). Giá và lô luôn do máy chủ tính. */
interface PosState {
  items: CartItemInput[]
  /** Tên hiển thị của sản phẩm trong giỏ (chỉ để vẽ giao diện). */
  names: Record<number, string>
  customerId: number | null
  voucherCode: string
  pointsRequested: number
  draftId: number | null
  exchangeReturnId: number | null
  paymentMethod: PaymentMethod
  amountReceived: string
  /** Id sản phẩm đang được chọn/focus (ở cả danh sách và giỏ hàng). */
  selectedProductId: number | null
  setSelectedProductId: (productId: number | null) => void
  addProduct: (productId: number, name: string, quantity?: number, takeFromDisplay?: boolean) => void
  setQuantity: (productId: number, quantity: number) => void
  setBatch: (productId: number, batchId: number | null) => void
  setTakeFromDisplay: (productId: number, value: boolean) => void
  removeProduct: (productId: number) => void
  setCustomer: (customerId: number | null) => void
  setVoucher: (code: string) => void
  setPoints: (points: number) => void
  setPayment: (method: PaymentMethod) => void
  setReceived: (value: string) => void
  loadDraft: (cart: CartInput & { amountReceived?: number | null }, draftId: number, names: Record<number, string>) => void
  setDraftId: (id: number | null) => void
  startExchange: (returnId: number) => void
  reset: () => void
}

const INITIAL = {
  items: [] as CartItemInput[],
  names: {} as Record<number, string>,
  customerId: null as number | null,
  voucherCode: '',
  pointsRequested: 0,
  draftId: null as number | null,
  exchangeReturnId: null as number | null,
  paymentMethod: 'CASH' as PaymentMethod,
  amountReceived: '',
  selectedProductId: null as number | null,
}

export const usePosStore = create<PosState>((set) => ({
  ...INITIAL,
  setSelectedProductId: (selectedProductId) => set({ selectedProductId }),
  addProduct: (productId, name, quantity = 1, takeFromDisplay = true) =>
    set((s) => {
      const existing = s.items.find((i) => i.productId === productId)
      const updatedItem = existing
        ? { ...existing, quantity: existing.quantity + quantity }
        : { productId, quantity, batchId: null, takeFromDisplay }
      const remaining = s.items.filter((i) => i.productId !== productId)
      return {
        selectedProductId: productId,
        names: { ...s.names, [productId]: name },
        items: [updatedItem, ...remaining],
      }
    }),
  setQuantity: (productId, quantity) =>
    set((s) => ({
      items: quantity <= 0 ? s.items.filter((i) => i.productId !== productId) : s.items.map((i) => (i.productId === productId ? { ...i, quantity } : i)),
    })),
  setBatch: (productId, batchId) => set((s) => ({ items: s.items.map((i) => (i.productId === productId ? { ...i, batchId } : i)) })),
  setTakeFromDisplay: (productId, takeFromDisplay) => set((s) => ({ items: s.items.map((i) => (i.productId === productId ? { ...i, takeFromDisplay, batchId: null } : i)) })),
  removeProduct: (productId) =>
    set((s) => ({
      items: s.items.filter((i) => i.productId !== productId),
      selectedProductId: s.selectedProductId === productId ? null : s.selectedProductId,
    })),
  setCustomer: (customerId) => set({ customerId, pointsRequested: 0, voucherCode: '' }),
  setVoucher: (voucherCode) => set({ voucherCode }),
  setPoints: (pointsRequested) => set({ pointsRequested }),
  setPayment: (paymentMethod) => set({ paymentMethod }),
  setReceived: (amountReceived) => set({ amountReceived }),
  loadDraft: (cart, draftId, names) =>
    set({
      ...INITIAL,
      names,
      items: cart.items.map((item) => ({ ...item, takeFromDisplay: item.takeFromDisplay ?? true })),
      customerId: cart.customerId,
      voucherCode: cart.voucherCode ?? '',
      pointsRequested: cart.pointsRequested,
      exchangeReturnId: cart.exchangeReturnId ?? null,
      amountReceived: cart.amountReceived == null ? '' : String(cart.amountReceived),
      draftId,
    }),
  setDraftId: (draftId) => set({ draftId }),
  startExchange: (exchangeReturnId) => set({ ...INITIAL, exchangeReturnId }),
  reset: () => set({ ...INITIAL }),
}))

/** Giỏ hàng gửi lên máy chủ. */
export function selectCart(s: PosState): CartInput {
  return {
    items: s.items,
    customerId: s.customerId,
    voucherCode: s.voucherCode.trim() || null,
    pointsRequested: s.pointsRequested,
    exchangeReturnId: s.exchangeReturnId,
  }
}
