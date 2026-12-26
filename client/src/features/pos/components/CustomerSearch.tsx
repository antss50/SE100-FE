import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2, Search, UserPlus } from 'lucide-react'
import { useEffect, useId, useState, type KeyboardEvent, type RefObject } from 'react'
import { useCan } from '../../../app/usePermission'
import { cn, toast } from '../../../components/ui'
import { queryKeys } from '../../../lib/query-keys'
import { customersService } from '../../../services/customers.service'
import type { CustomerItem } from '../../../types/api'
import { getErrorMessage } from '../../../utils/error'
import { formatNumber } from '../../../utils/format'
import { PHONE_ERROR, PHONE_PATTERN, QuickCreateCustomerModal } from './QuickCreateCustomerModal'

const MIN_CHARS = 2
const DEBOUNCE_MS = 250
const MAX_RESULTS = 6

interface CustomerSearchProps {
  inputRef: RefObject<HTMLInputElement | null>
  disabled: boolean
  onSelect: (customerId: number) => void
}

const isDigits = (value: string) => /^[0-9\s]+$/.test(value)
/** Gõ số có khoảng trắng (0901 234 567) vẫn tìm được. */
const normalize = (value: string) => (isDigits(value) ? value.replace(/\s+/g, '') : value.trim())

/** CUS-01, CUS-04: gõ tên hoặc SĐT ra gợi ý ngay; Enter với SĐT đầy đủ thì gắn khách hoặc mở tạo mới. */
export function CustomerSearch({ inputRef, disabled, onSelect }: CustomerSearchProps) {
  const listId = useId()
  const canCreate = useCan('CUSTOMER_EDIT')
  const [text, setText] = useState('')
  const [keyword, setKeyword] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState<{ fullName: string; phoneNumber: string } | null>(null)
  const term = normalize(text)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(term)
      setActiveIndex(0)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [term])

  const params = { keyword, page: 1, pageSize: MAX_RESULTS }
  const results = useQuery({
    queryKey: queryKeys.customers.list(params),
    queryFn: () => customersService.getCustomers(params),
    enabled: open && keyword.length >= MIN_CHARS,
    retry: false,
  })
  const settled = keyword === term && !results.isFetching
  const options = settled ? (results.data?.data.items ?? []) : []
  const showList = open && !error && term.length >= MIN_CHARS

  const choose = (customer: CustomerItem) => {
    if (customer.status !== 'ACTIVE') {
      toast.error('Khách hàng đã bị khóa ưu đãi, không thể gắn vào đơn')
      return
    }
    setText('')
    setOpen(false)
    onSelect(customer.id)
  }

  const openCreate = () => {
    setOpen(false)
    setCreating(isDigits(term) ? { fullName: '', phoneNumber: term } : { fullName: term, phoneNumber: '' })
  }

  const findExact = useMutation({
    mutationFn: (phone: string) => customersService.findByPhone(phone),
    onSuccess: (found) => {
      if (found) choose(found)
      else if (canCreate) openCreate()
      else toast.error('Không tìm thấy khách hàng với số điện thoại này')
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false)
      return
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length > 0) {
      e.preventDefault()
      setOpen(true)
      setActiveIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (!term || findExact.isPending) return
    if (PHONE_PATTERN.test(term)) findExact.mutate(term)
    else if (showList && options[activeIndex]) choose(options[activeIndex])
    else if (isDigits(term)) setError(PHONE_ERROR)
  }

  return (
    <>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Tìm khách hàng theo tên hoặc số điện thoại"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={showList && options[activeIndex] ? `${listId}-${activeIndex}` : undefined}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${listId}-error` : undefined}
            autoComplete="off"
            value={text}
            disabled={disabled}
            onChange={(e) => {
              setText(e.target.value)
              setError('')
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            placeholder="Khách lẻ · tìm tên hoặc SĐT (F3)"
            className={cn(
              'h-9 w-full rounded-xl border bg-white pl-9 pr-9 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:bg-neutral-soft',
              error ? 'border-danger' : 'border-line'
            )}
          />
          {(findExact.isPending || (showList && !settled)) && (
            <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" aria-hidden="true" />
          )}

          {showList && (
            // preventDefault giữ focus ở ô nhập để bấm chuột không đóng danh sách trước khi chọn
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-white shadow-xl"
            >
              <ul id={listId} role="listbox" aria-label="Khách hàng phù hợp" className="max-h-72 overflow-y-auto">
                {options.map((c, index) => {
                  const locked = c.status !== 'ACTIVE'
                  return (
                    <li
                      key={c.id}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={index === activeIndex}
                      aria-disabled={locked}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(c)}
                      className={cn(
                        'flex items-center justify-between gap-3 px-3 py-2',
                        locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                        index === activeIndex && 'bg-accent-soft/70'
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{c.fullName}</span>
                        <span className="block text-xs text-muted tabular-nums">{c.phoneNumber}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        {locked ? (
                          <span className="font-semibold text-danger">Đã khóa ưu đãi</span>
                        ) : (
                          <>
                            <span className="block font-semibold text-accent">{c.tier.tierName}</span>
                            <span className="block text-muted">{formatNumber(c.rewardPoints)} điểm</span>
                          </>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {options.length === 0 && (
                <p role="status" className="px-3 py-3 text-xs text-muted">
                  {!settled ? 'Đang tìm khách hàng...' : results.isError ? getErrorMessage(results.error) : 'Không có khách hàng phù hợp.'}
                </p>
              )}
              {settled && canCreate && options.length === 0 && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="flex w-full cursor-pointer items-center gap-2 border-t border-line px-3 py-2.5 text-left text-sm font-semibold text-accent hover:bg-accent-soft"
                >
                  <UserPlus className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Tạo khách mới “{term}”</span>
                </button>
              )}
            </div>
          )}
        </div>
        {canCreate && (
          <button
            type="button"
            aria-label="Tạo khách hàng mới"
            title="Tạo khách hàng mới"
            disabled={disabled}
            onClick={openCreate}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-line text-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UserPlus className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {error && (
        <p id={`${listId}-error`} role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
      {creating && (
        <QuickCreateCustomerModal
          initial={creating}
          onClose={() => setCreating(null)}
          onCreated={(id) => {
            setCreating(null)
            setText('')
            onSelect(id)
          }}
        />
      )}
    </>
  )
}
