import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Button, ConfirmDialog, NumberInput, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import { stockService } from '../../services/stock.service'
import type { InventoryCheckDetail } from '../../types/inventory'
import { getErrorMessage } from '../../utils/error'
import { formatDate, formatNumber } from '../../utils/format'

interface Entry {
  counted: string
  note: string
}

const parseCount = (value: string): number | null => {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** Nhân viên kho được phân công nhập số lượng thực tế và ghi chú, bấm Hoàn tất kiểm kê (không cần bước duyệt). */
export function CheckCountingForm({ check }: { check: InventoryCheckDetail }) {
  const queryClient = useQueryClient()
  const [entries, setEntries] = useState<Record<number, Entry>>(() =>
    Object.fromEntries(check.lines.map((l) => [l.id, { counted: l.countedQty === null ? '' : String(l.countedQty), note: l.note ?? '' }]))
  )
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [allocations, setAllocations] = useState<Record<number, string>>({})
  const batches = useQuery({ queryKey: queryKeys.stock.batches({ check: check.id, pageSize: 1000 }), queryFn: () => stockService.batches({ pageSize: 1000 }), enabled: check.checkType === 'DISPLAY' })
  const [completeOpen, setCompleteOpen] = useState(false)

  const payload = () => ({
    lines: check.lines.map((l) => ({ lineId: l.id, countedQty: parseCount(entries[l.id].counted), note: entries[l.id].note,
      verifiedLots: check.checkType === 'DISPLAY' ? (batches.data?.data.items ?? []).filter((batch) => batch.productId === l.productId).map((batch) => ({ batchId: batch.id, quantityChange: Number(allocations[batch.id] || 0) })).filter((lot) => lot.quantityChange !== 0) : undefined,
    })),
  })
  const filled = check.lines.filter((l) => parseCount(entries[l.id].counted) !== null).length
  const verified = check.checkType !== 'DISPLAY' || check.lines.every((line) => {
    const counted = parseCount(entries[line.id].counted)
    if (counted === null) return false
    const lots = (batches.data?.data.items ?? []).filter((batch) => batch.productId === line.productId)
    return lots.reduce((sum, batch) => sum + Number(allocations[batch.id] || 0), 0) === counted - line.snapshotQty && lots.every((batch) => allocations[batch.id] === undefined || Number.isInteger(Number(allocations[batch.id])))
  })
  const complete = filled === check.lines.length && verified
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.inventoryChecks.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.stock.all })
    void queryClient.invalidateQueries({ queryKey: queryKeys.pos.all })
  }

  const save = useMutation({
    mutationFn: () => inventoryChecksService.saveCounts(check.id, payload()),
    onSuccess: () => {
      toast.success('Đã lưu nháp kết quả kiểm đếm')
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const submit = useMutation({
    mutationFn: () => inventoryChecksService.submit(check.id, payload()),
    onSuccess: (res) => {
      toast.success(res.message ?? 'Đã hoàn tất kiểm kê')
      setCompleteOpen(false)
      refresh()
    },
    onError: (e) => {
      setCompleteOpen(false)
      toast.error(getErrorMessage(e))
    },
  })
  const cancel = useMutation({
    mutationFn: () => inventoryChecksService.cancel(check.id, cancelReason.trim()),
    onSuccess: () => {
      toast.success('Đã hủy phiếu, các lô được mở khóa')
      setCancelOpen(false)
      refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const busy = save.isPending || submit.isPending || cancel.isPending

  const set = (id: number, patch: Partial<Entry>) => setEntries((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }))

  return (
    <section className="rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-4 border-b border-line p-4">
        <h2 className="text-sm font-bold text-ink">Nhập kết quả kiểm kê</h2>
        <div className="flex flex-1 items-center gap-3">
          <div className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-accent-soft" role="progressbar" aria-valuenow={filled} aria-valuemax={check.lines.length}>
            <div className="h-full bg-accent" style={{ width: `${(filled / Math.max(1, check.lines.length)) * 100}%` }} />
          </div>
          <span className="text-xs text-muted">
            Đã nhập {filled}/{check.lines.length} {check.checkType === 'DISPLAY' ? 'sản phẩm' : 'lô'}
          </span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-sm">
          <thead>
            <tr className="bg-accent-soft/60 text-left text-xs font-semibold text-muted">
              <th className="px-4 py-2">STT</th>
              <th className="px-4 py-2">Mã sản phẩm</th>
              <th className="px-4 py-2">Tên sản phẩm</th>
              {check.checkType === 'WAREHOUSE' && <th className="px-4 py-2">Mã lô</th>}
              {check.checkType === 'WAREHOUSE' && <th className="px-4 py-2">Hạn sử dụng</th>}
              <th className="px-4 py-2 text-right">{check.checkType === 'DISPLAY' ? 'SL trưng bày theo hệ thống' : 'SL trong kho theo hệ thống'}</th>
              <th className="px-4 py-2 text-right">SL thực tế</th>
              <th className="px-4 py-2 text-right">Chênh lệch</th>
              <th className="px-4 py-2">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {check.lines.map((l, index) => {
              const counted = parseCount(entries[l.id].counted)
              const diff = counted === null ? null : counted - l.snapshotQty
              return (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="px-4 py-2 text-muted">{index + 1}</td>
                  <td className="px-4 py-2 font-mono text-xs">{l.sku}</td>
                  <td className="px-4 py-2 font-medium">{l.productName}</td>
                  {check.checkType === 'WAREHOUSE' && <td className="px-4 py-2 font-mono text-xs">{l.lotCode}</td>}
                  {check.checkType === 'WAREHOUSE' && <td className="px-4 py-2">{formatDate(l.expDate)}</td>}
                  <td className="px-4 py-2 text-right">{formatNumber(l.snapshotQty)}</td>
                  <td className="w-32 px-4 py-2">
                    <NumberInput
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="Chưa nhập"
                      aria-label={`Số đếm thực tế ${check.checkType === 'DISPLAY' ? `sản phẩm ${l.sku}` : `lô ${l.lotCode}`}`}
                      value={entries[l.id].counted}
                      onChange={(e) => set(l.id, { counted: e.target.value })}
                      className="w-full rounded-lg border border-line bg-white px-2 py-1.5 text-right text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
                    />
                  </td>
                  <td className="px-4 py-2 text-right font-semibold">
                    {diff === null ? <span className="text-muted">—</span> : <span className={diff < 0 ? 'text-danger' : diff > 0 ? 'text-success' : ''}>{diff > 0 ? `+${diff}` : diff}</span>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      value={entries[l.id].note}
                      maxLength={255}
                      aria-label={`Ghi chú ${check.checkType === 'DISPLAY' ? `sản phẩm ${l.sku}` : `lô ${l.lotCode}`}`}
                      placeholder="Ghi chú (tùy chọn)"
                      onChange={(e) => set(l.id, { note: e.target.value })}
                      className="w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {check.checkType === 'DISPLAY' && check.lines.map((line) => {
        const counted = parseCount(entries[line.id].counted)
        const diff = counted === null ? 0 : counted - line.snapshotQty
        return diff === 0 ? null : <div key={line.id} className="border-t border-line p-4 text-sm"><h3 className="font-semibold">Xác minh lô: {line.sku} · chênh lệch {diff > 0 ? '+' : ''}{diff}</h3><p className="text-xs text-muted">Phân bổ chênh lệch vào các lô trưng bày trước khi hoàn tất.</p><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(batches.data?.data.items ?? []).filter((batch) => batch.productId === line.productId).map((batch) => <label key={batch.id} className="text-xs">{batch.lotCode} · trên kệ {batch.displayQty}<input type="number" step="1" value={allocations[batch.id] ?? ''} onChange={(event) => setAllocations((current) => ({ ...current, [batch.id]: event.target.value }))} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm" placeholder="0" /></label>)}</div></div>
      })}
      <p className="border-t border-line p-4 text-xs text-muted">
        Chênh lệch = số thực tế − tồn đã chụp. Ô để trống là chưa nhập (không tính là 0 hay chênh lệch âm); số 0 là kết quả đếm hợp lệ.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
        <p className="text-sm text-muted">
          {complete ? 'Đã nhập đủ số đếm và xác minh lô, sẵn sàng hoàn tất.' : filled < check.lines.length ? `Chưa thể hoàn tất: còn ${check.lines.length - filled} dòng chưa nhập số đếm.` : 'Cần phân bổ chênh lệch trưng bày theo lô.'}
        </p>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => setCancelOpen(true)} disabled={busy}>
            Hủy phiếu
          </Button>
          <Button variant="secondary" onClick={() => save.mutate()} loading={save.isPending} disabled={busy}>
            Lưu nháp
          </Button>
          <Button icon={<CheckCircle2 className="size-4" aria-hidden="true" />} onClick={() => setCompleteOpen(true)} loading={submit.isPending} disabled={busy || !complete}>
            Hoàn tất kiểm kê
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={completeOpen}
        title="Hoàn tất kiểm kê?"
        message="Hệ thống sẽ điều chỉnh tồn tại vị trí kiểm kê và mở khóa hàng sau khi hoàn tất."
        confirmLabel="Hoàn tất kiểm kê"
        loading={submit.isPending}
        onConfirm={() => submit.mutate()}
        onCancel={() => setCompleteOpen(false)}
      />
      <ConfirmDialog
        open={cancelOpen}
        tone="danger"
        title="Hủy phiếu kiểm kho?"
        message={<label className="block text-sm">Nhập lý do hủy phiếu<input value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} className="mt-2 w-full rounded-xl border border-line px-3 py-2" placeholder="Lý do hủy" /></label>}
        confirmLabel="Hủy phiếu"
        confirmDisabled={!cancelReason.trim()}
        loading={cancel.isPending}
        onConfirm={() => { if (cancelReason.trim()) cancel.mutate() }}
        onCancel={() => setCancelOpen(false)}
      />
    </section>
  )
}
