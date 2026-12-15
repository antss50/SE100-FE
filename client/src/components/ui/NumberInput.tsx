import { forwardRef, useCallback, useEffect, useRef, useState, type InputHTMLAttributes } from 'react'

function digitsAndDecimal(value: string): string {
  const cleaned = value.replace(/,/g, '').replace(/[^\d.-]/g, '')
  const negative = cleaned.startsWith('-') ? '-' : ''
  const unsigned = cleaned.replace(/-/g, '')
  const [integer = '', ...fraction] = unsigned.split('.')
  return `${negative}${integer}${fraction.length ? `.${fraction.join('')}` : ''}`
}

function groupDigits(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  const raw = digitsAndDecimal(String(value))
  const negative = raw.startsWith('-') ? '-' : ''
  const unsigned = negative ? raw.slice(1) : raw
  const [integer = '', ...fraction] = unsigned.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${negative}${grouped}${fraction.length ? `.${fraction.join('')}` : ''}`
}

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue'> {
  type?: 'number' | 'text'
  value?: string | number
  defaultValue?: string | number
  valueAsNumber?: boolean
  setValueAs?: (value: unknown) => unknown
}

/** Text input that groups digits for display while exposing plain numeric text to callbacks and form refs. */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  { value, defaultValue, onChange, onBlur, name, inputMode, type: _type, valueAsNumber: _valueAsNumber, setValueAs: _setValueAs, ...rest },
  forwardedRef
) {
  const controlled = value !== undefined
  const [display, setDisplay] = useState(() => groupDigits(value ?? defaultValue))
  const hiddenRef = useRef<HTMLInputElement | null>(null)
  const rawRef = useRef<string>(digitsAndDecimal(String(value ?? defaultValue ?? '')))

  useEffect(() => {
    if (controlled) {
      rawRef.current = digitsAndDecimal(String(value ?? ''))
      setDisplay(groupDigits(value))
    }
  }, [controlled, value])

  // Sync display when uncontrolled form libraries (e.g. react-hook-form reset/setValue) mutate ref.value directly.
  useEffect(() => {
    if (controlled || !hiddenRef.current) return
    const next = hiddenRef.current.value
    if (next !== rawRef.current) {
      rawRef.current = next
      setDisplay(groupDigits(next))
    }
  })

  const setHiddenRef = useCallback(
    (node: HTMLInputElement | null) => {
      hiddenRef.current = node
      if (typeof forwardedRef === 'function') forwardedRef(node)
      else if (forwardedRef) forwardedRef.current = node
      if (node && !controlled && node.value !== rawRef.current) {
        rawRef.current = node.value
        setDisplay(groupDigits(node.value))
      }
    },
    [forwardedRef, controlled]
  )

  return (
    <>
      {!controlled && (
        <input
          ref={setHiddenRef}
          type="hidden"
          name={name}
          defaultValue={defaultValue !== undefined ? digitsAndDecimal(String(defaultValue)) : undefined}
        />
      )}
      <input
        {...rest}
        ref={controlled ? forwardedRef : undefined}
        type="text"
        inputMode={inputMode ?? 'decimal'}
        value={display}
        onChange={(event) => {
          const raw = digitsAndDecimal(event.currentTarget.value)
          rawRef.current = raw
          setDisplay(groupDigits(raw))
          if (!controlled && hiddenRef.current) {
            hiddenRef.current.value = raw
            onChange?.({
              ...event,
              target: hiddenRef.current,
              currentTarget: hiddenRef.current,
            })
            return
          }
          event.currentTarget.value = raw
          onChange?.(event)
          event.currentTarget.value = groupDigits(raw)
        }}
        onBlur={(event) => {
          if (!controlled && hiddenRef.current) {
            onBlur?.({
              ...event,
              target: hiddenRef.current,
              currentTarget: hiddenRef.current,
            })
            return
          }
          onBlur?.(event)
        }}
      />
    </>
  )
})
