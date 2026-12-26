import { create } from 'zustand'

export type ToastTone = 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  tone: ToastTone
  message: string
}

interface ToastState {
  toasts: ToastItem[]
  /** Góc hiển thị; màn có nút chính ở góc phải dưới (POS) chuyển sang trái. */
  side: 'left' | 'right'
  setSide: (side: 'left' | 'right') => void
  push: (tone: ToastTone, message: string) => void
  dismiss: (id: number) => void
}

const AUTO_DISMISS_MS = 5000
let nextId = 1

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  side: 'right',
  setSide: (side) => set({ side }),
  push: (tone, message) => {
    const id = nextId++
    set({ toasts: [...get().toasts, { id, tone, message }] })
    setTimeout(() => get().dismiss(id), AUTO_DISMISS_MS)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))

/** Gọi ngoài React hoặc trong handler: `toast.success('Đã lưu')`. */
export const toast = {
  success: (message: string) => useToastStore.getState().push('success', message),
  error: (message: string) => useToastStore.getState().push('error', message),
  info: (message: string) => useToastStore.getState().push('info', message),
}
