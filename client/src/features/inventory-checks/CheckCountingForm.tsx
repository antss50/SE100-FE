import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Button, ConfirmDialog, NumberInput, cn, groupRowsByKey, toast } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { inventoryChecksService } from '../../services/inventory-checks.service'
import { stockService } from '../../services/stock.service'
import type { InventoryCheckDetail, InventoryCheckLine } from '../../types/inventory'
import type { StockBatchItem } from '../../types/stock'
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

const batchDisplayQty = (batch: StockBatchItem): number =>
  batch.onHandQty !== undefined ? batch.onHandQty - batch.warehouseQty : batch.displayQty

/** Nhân viên kho được phân công nhập số lượng thực tế và ghi chú, bấm Hoàn tất kiểm kê (không cần bước duyệt). */
export function CheckCountingForm({ check }: { check: InventoryCheckDetail }) {
  const queryClient = useQueryClient()
  const [entries, setEntries] = useState<Record<number, Entry>>(() =>
    Object.fromEntries(check.lines.map((l) => [l.id, { counted: l.countedQty === null ? '' : String(l.countedQty), note: l.note ?? '' }]))
  )
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [lotCounts, setLotCounts] = useState<Record<number, string>>({})
  const batches = useQuery({ queryKey: queryKeys.stock.batches({ check: check.id, pageSize: 1000 }), queryFn: () => stockService.batches({ pageSize: 1000 }), enabled: check.checkType === 'DISPLAY' })
  const [completeOpen, setCompleteOpen] = useState(false)

  const getLotInputValue = (batch: StockBatchItem, line: InventoryCheckLine): string => {
    if (lotCounts[batch.id] !== undefined) return lotCounts[batch.id]
    const saved = line.verifiedLots?.find((lot) => lot.batchId === batch.id)
    return String(batchDisplayQty(batch) + (saved?.quantityChange ?? 0))
  }

  const getLineLots = (productId: number) =>
    (batches.data?.data.items ?? []).filter((batch) => batch.productId === productId)

  const payload = () => ({
    lines: check.lines.map((l) => {
      const counted = parseCount(entries[l.id].counted)
      const diff = counted === null ? 0 : counted - l.snapshotQty
      return {
        lineId: l.id,
        countedQty: counted,
        note: entries[l.id].note,
        verifiedLots:
          check.checkType === 'DISPLAY' && diff !== 0
            ? getLineLots(l.productId)
              .map((batch) => {
                const actual = parseCount(getLotInputValue(batch, l))
                return { batchId: batch.id, quantityChange: actual === null ? 0 : actual - batchDisplayQty(batch) }
              })
              .filter((lot) => lot.quantityChange !== 0)
            : undefined,
      }
    }),
  })
  const filled = check.lines.filter((l) => parseCount(entries[l.id].counted) !== null).length
  const verified = check.checkType !== 'DISPLAY' || check.lines.every((line) => {
    const counted = parseCount(entries[line.id].counted)
    if (counted === null) return false
    const diff = counted - line.snapshotQty
    if (diff === 0) return true
    const lots = getLineLots(line.productId)
    if (lots.length === 0) return false
    let totalChange = 0
    for (const batch of lots) {
      const actual = parseCount(getLotInputValue(batch, line))
      if (actual === null) return false
      totalChange += actual - batchDisplayQty(batch)
    }
    return totalChange === diff
  })
  const complete = check.lines.length > 0 && filled === check.lines.length && verified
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
        <table className="w-full min-w-[820px] border-collapse text-left text-sm font-normal text-ink">
          <thead>
            <tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted">
              <th className="whitespace-nowrap px-4 py-3">STT</th>
              <th className="whitespace-nowrap px-4 py-3">Sản phẩm &amp; SKU</th>
              {check.checkType === 'WAREHOUSE' && <th className="whitespace-nowrap px-4 py-3">Mã lô</th>}
              {check.checkType === 'WAREHOUSE' && <th className="whitespace-nowrap px-4 py-3">Hạn sử dụng</th>}
              <th className="whitespace-nowrap px-4 py-3 text-right">{check.checkType === 'DISPLAY' ? 'SL trưng bày theo hệ thống' : 'SL trong kho theo hệ thống'}</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">SL thực tế</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">Chênh lệch</th>
              <th className="whitespace-nowrap px-4 py-3">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              let rowIndex = 0
              return groupRowsByKey(check.lines, (l) => l.productId).map((group) => (
                <Fragment key={group[0].productId}>
                  {group.map((l, pos) => {
                    const index = rowIndex++
                    const counted = parseCount(entries[l.id].counted)
                    const diff = counted === null ? null : counted - l.snapshotQty
                    return (
                      <tr key={l.id} className="border-t border-line align-top">
                        <td className="whitespace-nowrap px-4 py-3 text-muted tabular-nums">{index + 1}</td>
                        {pos === 0 && (
                          <td
                            rowSpan={group.length > 1 ? group.length : undefined}
                            className={cn('whitespace-nowrap px-4 py-3 align-top', group.length > 1 && 'border-r border-line/60')}
                          >
                            <p className="font-medium text-ink">{l.productName}</p>
                            <p className="font-mono text-xs text-muted">{l.sku}</p>
                            {group.length > 1 && (
                              <span className="mt-1 inline-block rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                                {group.length} lô
                              </span>
                            )}
                          </td>
                        )}
                        {check.checkType === 'WAREHOUSE' && <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium">{l.lotCode}</td>}
                        {check.checkType === 'WAREHOUSE' && <td className="whitespace-nowrap px-4 py-3">{formatDate(l.expDate)}</td>}
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatNumber(l.snapshotQty)}</td>
                        <td className="w-32 whitespace-nowrap px-4 py-2.5">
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
                        <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                          {diff === null ? <span className="text-muted">—</span> : <span className={diff < 0 ? 'text-danger' : diff > 0 ? 'text-success' : ''}>{diff > 0 ? `+${diff}` : diff}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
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
                </Fragment>
              ))
            })()}
          </tbody>
        </table>
      </div>
      {check.checkType === 'DISPLAY' && check.lines.map((line) => {
        const counted = parseCount(entries[line.id].counted)
        const diff = counted === null ? 0 : counted - line.snapshotQty
        if (diff === 0 || counted === null) return null
        const lots = getLineLots(line.productId)
        const parsedLots = lots.map((batch) => {
          const systemQty = batchDisplayQty(batch)
          const raw = getLotInputValue(batch, line)
          const actual = parseCount(raw)
          const lotDiff = actual === null ? null : actual - systemQty
          return { batch, systemQty, raw, actual, lotDiff }
        })
        const allValid = parsedLots.length > 0 && parsedLots.every((item) => item.actual !== null)
        const totalActual = parsedLots.reduce((sum, item) => sum + (item.actual ?? 0), 0)
        const totalChange = parsedLots.reduce((sum, item) => sum + (item.lotDiff ?? 0), 0)
        const matched = allValid && totalChange === diff
        const remaining = diff - totalChange

        return (
          <div key={line.id} className="border-t border-line bg-card/40 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-ink">
                  Xác minh theo lô: {line.productName} ({line.sku})
                </h3>
                <p className="text-xs text-muted">
                  Nhập <strong>SL thực tế trên kệ</strong> của từng lô.
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold',
                  matched ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'
                )}
              >
                {matched
                  ? `Đã khớp (${formatNumber(totalActual)}/${formatNumber(counted)})`
                  : `Tổng các lô: ${formatNumber(totalActual)}/${formatNumber(counted)} · còn ${remaining > 0 ? `+${remaining}` : remaining}`}
              </span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {parsedLots.map(({ batch, systemQty, raw, lotDiff }) => (
                <label
                  key={batch.id}
                  className="rounded-xl border border-line bg-white p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-ink">{batch.lotCode}</span>
                    <span className="text-muted">Hệ thống: {formatNumber(systemQty)}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <NumberInput
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      aria-label={`SL thực tế trên kệ lô ${batch.lotCode}`}
                      value={raw}
                      onChange={(event) => setLotCounts((current) => ({ ...current, [batch.id]: event.target.value }))}
                      className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm font-medium text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
                    />
                    <span
                      className={cn(
                        'shrink-0 text-xs font-semibold tabular-nums',
                        lotDiff === null || lotDiff === 0 ? 'text-muted' : lotDiff < 0 ? 'text-danger' : 'text-success'
                      )}
                    >
                      {lotDiff === null ? '—' : lotDiff === 0 ? 'Khớp' : lotDiff > 0 ? `+${lotDiff}` : lotDiff}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )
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
