import { Fragment, useMemo, type ReactNode } from 'react'
import { cn } from './cn'
import { EmptyState, ErrorState, LoadingState } from './Feedback'

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T, index: number) => ReactNode
  className?: string
  /** Class áp dụng riêng cho ô `<td>` (không ảnh hưởng `<th>`). */
  cellClassName?: string
  align?: 'left' | 'right' | 'center'
  /** Nếu true và DataTable có groupBy, ô của cột này được gộp bằng rowSpan theo nhóm. */
  mergeByGroup?: boolean
  /** Render tùy chọn cho ô gộp, nhận thêm số dòng trong nhóm (vd. để hiện badge "2 lô"). */
  renderMerged?: (row: T, groupSize: number) => ReactNode
}

export interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[] | undefined
  rowKey: (row: T) => string | number
  /** Khóa gom nhóm (vd. productId / sku) để gộp các cột có mergeByGroup bằng rowSpan. */
  groupBy?: (row: T) => string | number
  /** Thu gọn padding ngang/dọc cho bảng nhiều cột để vừa chiều ngang màn hình. */
  compact?: boolean
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  caption?: string
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string | undefined
}

/** Gom các dòng cùng khóa vào một nhóm, giữ nguyên thứ tự xuất hiện đầu tiên của từng nhóm. */
export function groupRowsByKey<T>(rows: readonly T[], keyFn: (row: T) => string | number): T[][] {
  const map = new Map<string | number, T[]>()
  for (const row of rows) {
    const key = keyFn(row)
    const group = map.get(key)
    if (group) group.push(row)
    else map.set(key, [row])
  }
  return [...map.values()]
}

/** Ô chữ được xuống dòng khi bảng chật để không phải cuộn ngang; ô canh phải (số, tiền) luôn giữ một dòng. */
const CELL_ALIGN = { left: 'text-left', right: 'text-right whitespace-nowrap', center: 'text-center' }
const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' }

/** Bảng dữ liệu có đủ 3 trạng thái: đang tải, lỗi, rỗng. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  groupBy,
  compact = false,
  loading = false,
  error,
  onRetry,
  emptyTitle = 'Chưa có dữ liệu',
  emptyDescription,
  emptyAction,
  caption,
  onRowClick,
  rowClassName,
}: DataTableProps<T>) {
  let body: ReactNode = null
  if (loading) body = <LoadingState />
  else if (error) body = <ErrorState message={error} onRetry={onRetry} />
  else if (!rows || rows.length === 0) body = <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />

  const groups = useMemo(() => {
    if (!rows || rows.length === 0) return []
    return groupBy ? groupRowsByKey(rows, groupBy) : rows.map((row) => [row])
  }, [rows, groupBy])

  const cellPad = compact ? 'px-2 py-2.5' : 'px-3 py-3'
  let rowIndex = 0

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm font-normal text-ink">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line bg-accent-soft/60">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn('text-xs font-semibold text-muted', cellPad, ALIGN[c.align ?? 'left'], c.className)}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        {!body && (
          <tbody>
            {groups.map((group) => (
              <Fragment key={rowKey(group[0])}>
                {group.map((row, posInGroup) => {
                  const currentIndex = rowIndex++
                  return (
                    <tr
                      key={rowKey(row)}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        posInGroup === 0 ? 'border-t border-line' : 'border-t border-line/50',
                        onRowClick && 'cursor-pointer transition-colors hover:bg-accent-soft/30',
                        rowClassName?.(row)
                      )}
                    >
                      {columns.map((c) => {
                        if (groupBy && c.mergeByGroup) {
                          if (posInGroup > 0) return null
                          const merged = group.length > 1
                          return (
                            <td
                              key={c.key}
                              rowSpan={merged ? group.length : undefined}
                              onClick={merged && onRowClick ? (e) => e.stopPropagation() : undefined}
                              className={cn(
                                'text-sm font-normal text-ink',
                                cellPad,
                                merged && 'border-r border-line bg-white align-middle',
                                merged && onRowClick && 'cursor-default',
                                CELL_ALIGN[c.align ?? 'left'],
                                c.className,
                                c.cellClassName
                              )}
                            >
                              {c.renderMerged ? c.renderMerged(row, group.length) : c.render(row, currentIndex)}
                            </td>
                          )
                        }
                        return (
                          <td
                            key={c.key}
                            className={cn('text-sm font-normal text-ink', cellPad, CELL_ALIGN[c.align ?? 'left'], c.className, c.cellClassName)}
                          >
                            {c.render(row, currentIndex)}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        )}
      </table>
      {body}
    </div>
  )
}
