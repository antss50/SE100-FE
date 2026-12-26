import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'

interface QuantityStepperProps {
  name: string
  quantity: number
  /** Tồn khả dụng ở vị trí đang chọn; chưa tải xong thì `undefined`. */
  available: number | undefined
  disabled: boolean
  onChange: (quantity: number) => void
  onExceed: () => void
}

/** Tăng/giảm hoặc gõ thẳng số lượng. Giá trị hợp lệ được ghi ngay khi gõ để F9 luôn dùng đúng số đang hiện. */
export function QuantityStepper({ name, quantity, available, disabled, onChange, onExceed }: QuantityStepperProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const buttonClass =
    'grid size-7 cursor-pointer place-items-center text-ink-soft hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40'

  const type = (raw: string) => {
    const digits = raw.replace(/\D/g, '')
    const next = Number(digits)
    if (!next || available === undefined) {
      setDraft(digits)
      return
    }
    setDraft(null)
    if (next > available) {
      if (available > 0) onChange(available)
      onExceed()
      return
    }
    onChange(next)
  }

  return (
    <div className="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-line bg-white focus-within:border-accent">
      <button
        type="button"
        aria-label={`Giảm số lượng ${name}`}
        disabled={disabled || quantity <= 1}
        onClick={() => onChange(quantity - 1)}
        className={buttonClass}
      >
        <Minus className="size-3.5" aria-hidden="true" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Số lượng ${name}`}
        value={draft ?? String(quantity)}
        disabled={disabled}
        onFocus={(e) => e.target.select()}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-7 w-8 bg-transparent text-center text-sm font-semibold tabular-nums text-ink outline-none"
      />
      <button
        type="button"
        aria-label={`Tăng số lượng ${name}`}
        disabled={disabled}
        onClick={() => (available === undefined || quantity >= available ? onExceed() : onChange(quantity + 1))}
        className={buttonClass}
      >
        <Plus className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
