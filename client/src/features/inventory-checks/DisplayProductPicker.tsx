import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { DataTable, type Column } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { stockService } from '../../services/stock.service'
import { getErrorMessage } from '../../utils/error'
import { formatNumber } from '../../utils/format'

interface DisplayProductRow {
  id: number
  sku: string
  productName: string
  displayQty: number
  locked: boolean
}

interface Props {
  selectedIds: number[]
  onChange: (ids: number[]) => void
}

/** Chọn sản phẩm trưng bày; mỗi sản phẩm có đúng một dòng dù có nhiều lô. */
export function DisplayProductPicker({ selectedIds, onChange }: Props) {
  const [keyword, setKeyword] = useState('')
  const batches = useQuery({
    queryKey: queryKeys.stock.batches({ scope: 'display-check-products', pageSize: 1000 }),
    queryFn: () => stockService.batches({ pageSize: 1000 }),
  })
  const rows = useMemo(() => {
    const byProduct = new Map<number, DisplayProductRow>()
    for (const batch of batches.data?.data.items ?? []) {
      const previous = byProduct.get(batch.productId)
      byProduct.set(batch.productId, {
        id: batch.productId,
        sku: batch.sku,
        productName: batch.productName,
        displayQty: (previous?.displayQty ?? 0) + (batch.onHandQty ?? 0) - batch.warehouseQty,
        locked: (previous?.locked ?? false) || Boolean(batch.displayLockedByCheckId),
      })
    }
    const search = keyword.trim().toLocaleLowerCase('vi-VN')
    return [...byProduct.values()]
      .filter((row) => !search || `${row.sku} ${row.productName}`.toLocaleLowerCase('vi-VN').includes(search))
      .sort((a, b) => a.sku.localeCompare(b.sku))
  }, [batches.data, keyword])

  const columns: Column<DisplayProductRow>[] = [
    {
      key: 'pick',
      header: 'Chọn',
      render: (row) => (
        <input
          type="checkbox"
          className="size-6 accent-accent"
          aria-label={`Chọn sản phẩm ${row.sku}`}
          checked={selectedIds.includes(row.id)}
          disabled={row.locked}
          title={row.locked ? 'Sản phẩm có lô đang bị khóa bởi phiếu kiểm kê khác' : undefined}
          onChange={() => onChange(selectedIds.includes(row.id) ? selectedIds.filter((id) => id !== row.id) : [...selectedIds, row.id])}
        />
      ),
    },
    { key: 'sku', header: 'Mã sản phẩm', render: (row) => <span className="font-mono text-xs">{row.sku}</span> },
    { key: 'name', header: 'Tên sản phẩm', render: (row) => row.productName },
    { key: 'display', header: 'SL trưng bày theo hệ thống', align: 'right', render: (row) => formatNumber(row.displayQty) },
  ]

  return (
    <div className="rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <label className="min-w-64 flex-1">
          <span className="sr-only">Tìm sản phẩm trưng bày</span>
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="Tìm SKU hoặc tên sản phẩm..."
            className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
          />
        </label>
        <span className="text-sm text-muted">Đã chọn {selectedIds.length} sản phẩm</span>
      </div>
      <DataTable
        caption="Chọn sản phẩm kiểm kê trưng bày"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={batches.isLoading}
        error={batches.error ? getErrorMessage(batches.error) : null}
        onRetry={() => void batches.refetch()}
        emptyTitle="Không có sản phẩm phù hợp"
      />
    </div>
  )
}
