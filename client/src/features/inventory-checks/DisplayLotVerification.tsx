import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import { stockService } from '../../services/stock.service'
import type { InventoryCheckDetail } from '../../types/inventory'
import { getErrorMessage } from '../../utils/error'
import { formatDate } from '../../utils/format'

export function DisplayLotVerification({ check }: { check: InventoryCheckDetail }) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Record<number, string>>(() => Object.fromEntries(check.lines.flatMap((line) => (line.verifiedLots ?? []).map((lot) => [lot.batchId, String(lot.quantityChange)]))))
  const batches = useQuery({ queryKey: queryKeys.stock.batches({ verification: check.id }), queryFn: () => stockService.batches({ pageSize: 500 }) })
  const verify = useMutation({
    mutationFn: () => inventoryChecksService.verifyLots(check.id, check.lines.filter((line) => line.differenceQty).map((line) => ({
      lineId: line.id,
      lots: (batches.data?.data.items ?? []).filter((batch) => batch.productId === line.productId).map((batch) => ({ batchId: batch.id, quantityChange: Number(values[batch.id] || 0) })).filter((lot) => lot.quantityChange !== 0),
    }))),
    onSuccess: () => { toast.success('Đã xác minh lô'); void queryClient.invalidateQueries({ queryKey: queryKeys.inventoryChecks.all }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const lines = check.lines.filter((line) => line.differenceQty)
  const ready = lines.every((line) => {
    const entries = (batches.data?.data.items ?? []).filter((batch) => batch.productId === line.productId)
    return entries.every((batch) => values[batch.id] === undefined || Number.isInteger(Number(values[batch.id]))) && entries.reduce((n, batch) => n + Number(values[batch.id] || 0), 0) === line.differenceQty
  })
  return <section className="rounded-2xl border border-line bg-white p-5">
    <h2 className="text-sm font-bold text-ink">Xác minh lô trưng bày trước khi duyệt</h2>
    <p className="mt-1 text-xs text-muted">Phân bổ chênh lệch của từng sản phẩm vào các lô thực tế trên kệ. Tổng phân bổ phải khớp chênh lệch đã kiểm.</p>
    {lines.map((line) => <div key={line.id} className="mt-4 rounded-xl border border-line p-3 text-sm">
      <p className="font-semibold">{line.sku} · {line.productName} · chênh lệch {line.differenceQty! > 0 ? '+' : ''}{line.differenceQty}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(batches.data?.data.items ?? []).filter((batch) => batch.productId === line.productId).map((batch) => <label key={batch.id} className="text-xs">{batch.lotCode} · HSD {formatDate(batch.expDate)} · trên kệ {batch.displayQty}<input type="number" step="1" value={values[batch.id] ?? ''} onChange={(e) => setValues((current) => ({ ...current, [batch.id]: e.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm" placeholder="0" /></label>)}</div>
    </div>)}
    <div className="mt-4 flex items-center gap-3"><Button disabled={!ready || verify.isPending || batches.isLoading} loading={verify.isPending} onClick={() => verify.mutate()}>Lưu xác minh lô</Button>{!ready && <span className="text-xs text-danger">Phân bổ chưa khớp chênh lệch.</span>}</div>
  </section>
}
