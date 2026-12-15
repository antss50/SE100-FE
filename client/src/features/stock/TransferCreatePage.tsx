import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, ScanLine, Trash2 } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../app/store'
import { Button, ConfirmDialog, PageHeader, toast } from '../../components/ui'
import { stockService } from '../../services/stock.service'
import { transfersService } from '../../services/transfers.service'
import type { StockBatchItem, TransferDirection } from '../../types/stock'
import { getErrorMessage } from '../../utils/error'
import { formatDate, formatDateTime, formatNumber } from '../../utils/format'

interface DraftLine { id: number; productId: number; batchId: number | null; lotCode: string; quantity: number }

const directionLabels: Record<TransferDirection, string> = {
  WAREHOUSE_TO_DISPLAY: 'Từ kho ra kệ trưng bày',
  DISPLAY_TO_WAREHOUSE: 'Từ kệ trưng bày về kho',
}
const inputClass = 'w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15'

function sourceAvailable(batch: StockBatchItem, direction: TransferDirection): number {
  const blocked = batch.blockedQty ?? 0
  return direction === 'WAREHOUSE_TO_DISPLAY'
    ? Math.max(0, batch.warehouseQty - blocked)
    : Math.max(0, batch.displayQty - Math.max(0, blocked - batch.warehouseQty))
}

function isCheckLocked(batch: StockBatchItem): boolean {
  return Boolean(batch.lockedByCheckId || batch.displayLockedByCheckId)
}

function hasStockForDirection(batch: StockBatchItem, direction: TransferDirection): boolean {
  return (direction === 'DISPLAY_TO_WAREHOUSE' || batch.expiryStatus !== 'EXPIRED') &&
    sourceAvailable(batch, direction) > 0
}

function eligible(batch: StockBatchItem, direction: TransferDirection): boolean {
  return !isCheckLocked(batch) && hasStockForDirection(batch, direction)
}

function sortFefo(a: StockBatchItem, b: StockBatchItem) {
  return a.expDate.localeCompare(b.expDate) || a.id - b.id
}

export function TransferCreatePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const creator = useAuthStore((state) => state.user?.fullName ?? '—')
  const [createdAt] = useState(() => new Date().toISOString())
  const [direction, setDirection] = useState<TransferDirection>('WAREHOUSE_TO_DISPLAY')
  const [note, setNote] = useState('')
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const nextLineId = useRef(1)
  const scanRef = useRef<HTMLInputElement>(null)

  const batchesQuery = useQuery({
    queryKey: ['stock', 'transfer-pick', 1000],
    queryFn: () => stockService.batches({ pageSize: 1000 }),
  })
  const batches = useMemo(() => batchesQuery.data?.data.items ?? [], [batchesQuery.data])
  const batchById = useMemo(() => new Map(batches.map((batch) => [batch.id, batch])), [batches])
  const products = useMemo(() => {
    const distinct = new Map<number, StockBatchItem>()
    for (const batch of batches) {
      if (!hasStockForDirection(batch, direction)) continue
      const existing = distinct.get(batch.productId)
      if (!existing || (isCheckLocked(existing) && !isCheckLocked(batch))) {
        distinct.set(batch.productId, batch)
      }
    }
    return [...distinct.values()].sort((a, b) => a.productName.localeCompare(b.productName, 'vi-VN'))
  }, [batches, direction])
  const isProductCheckLocked = (productId: number) =>
    productId > 0 &&
    !batches.some((batch) => batch.productId === productId && eligible(batch, direction)) &&
    batches.some((batch) => batch.productId === productId && hasStockForDirection(batch, direction) && isCheckLocked(batch))
  const candidatesFor = (productId: number) => batches
    .filter((batch) => batch.productId === productId && eligible(batch, direction))
    .sort(sortFefo)
  const groups = useMemo(() => {
    const result: { key: number; productId: number; lines: DraftLine[] }[] = []
    for (const line of lines) {
      const group = line.productId ? result.find((item) => item.productId === line.productId) : undefined
      if (group) group.lines.push(line)
      else result.push({ key: line.id, productId: line.productId, lines: [line] })
    }
    return result
  }, [lines])
  const orderedLines = groups.flatMap((group) => group.lines)
  const productCount = new Set(lines.filter((line) => line.productId).map((line) => line.productId)).size
  const totalQuantity = lines.reduce((sum, line) => sum + (Number.isFinite(line.quantity) ? line.quantity : 0), 0)
  const allocated = (batchId: number) => lines.reduce((sum, line) => sum + (line.batchId === batchId ? line.quantity : 0), 0)
  const lineValid = (line: DraftLine) => {
    const batch = line.batchId ? batchById.get(line.batchId) : undefined
    return Boolean(batch && batch.productId === line.productId && eligible(batch, direction) &&
      batch.lotCode.toLocaleLowerCase('vi-VN') === line.lotCode.trim().toLocaleLowerCase('vi-VN') &&
      Number.isInteger(line.quantity) && line.quantity > 0 && allocated(batch.id) <= sourceAvailable(batch, direction) &&
      lines.filter((item) => item.batchId === batch.id).length === 1)
  }
  const validLines = lines.length > 0 && lines.every(lineValid)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F2') { event.preventDefault(); scanRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const makeLine = (productId = 0, batch?: StockBatchItem): DraftLine => ({
    id: nextLineId.current++, productId, batchId: batch?.id ?? null,
    lotCode: batch?.lotCode ?? '', quantity: 1,
  })
  const nextBatch = (productId: number, current: DraftLine[]) =>
    candidatesFor(productId).find((batch) => !current.some((line) => line.batchId === batch.id))
  const canAddLot = (productId: number, current: DraftLine[]) => {
    const remaining = candidatesFor(productId).filter((batch) => !current.some((line) => line.batchId === batch.id))
    const unassigned = current.filter((line) => line.productId === productId && !line.batchId).length
    return remaining.length > unassigned
  }
  const addLot = (productId: number) => {
    if (!productId || !canAddLot(productId, lines)) return
    const batch = direction === 'WAREHOUSE_TO_DISPLAY' ? nextBatch(productId, lines) : undefined
    const next = makeLine(productId, batch)
    setLines((current) => {
      const last = current.findLastIndex((line) => line.productId === productId)
      const updated = [...current]
      updated.splice(last + 1, 0, next)
      return updated
    })
  }
  const changeProduct = (groupIds: number[], productId: number) => {
    setLines((current) => {
      const occupied = new Set(current.filter((line) => !groupIds.includes(line.id)).map((line) => line.batchId))
      const suggestion = direction === 'WAREHOUSE_TO_DISPLAY'
        ? candidatesFor(productId).find((batch) => !occupied.has(batch.id)) : undefined
      return current.map((line) => groupIds.includes(line.id)
        ? { ...line, productId, batchId: line.id === groupIds[0] ? suggestion?.id ?? null : null,
          lotCode: line.id === groupIds[0] ? suggestion?.lotCode ?? '' : '' }
        : line)
    })
  }
  const changeLot = (lineId: number, productId: number, value: string) => {
    const match = candidatesFor(productId).find((batch) => batch.lotCode.toLocaleLowerCase('vi-VN') === value.trim().toLocaleLowerCase('vi-VN'))
    setLines((current) => current.map((line) => line.id === lineId
      ? { ...line, lotCode: value, batchId: match?.id ?? null } : line))
  }
  const scan = () => {
    const term = search.trim().toLocaleLowerCase('vi-VN')
    if (!term) return
    const product = products.find((item) => [item.sku, item.barcode, item.productName]
      .some((value) => value?.toLocaleLowerCase('vi-VN') === term)) ??
      products.find((item) => `${item.sku} ${item.barcode ?? ''} ${item.productName}`.toLocaleLowerCase('vi-VN').includes(term))
    if (!product) { toast.error(`Không tìm thấy sản phẩm với mã hoặc tên "${search.trim()}"`); return }
    if (isProductCheckLocked(product.productId)) {
      if (!lines.some((line) => line.productId === product.productId)) {
        const lockedBatch = batches.find((batch) => batch.productId === product.productId && hasStockForDirection(batch, direction))
        const blank = lines.find((line) => !line.productId)
        if (blank) {
          setLines((current) => current.map((line) => line.id === blank.id
            ? { ...line, productId: product.productId, batchId: lockedBatch?.id ?? null, lotCode: lockedBatch?.lotCode ?? '' } : line))
        } else {
          setLines((current) => [...current, makeLine(product.productId, lockedBatch)])
        }
      }
      setSearch('')
      return
    }
    const emptyLine = lines.find((line) => line.productId === product.productId && !line.batchId && !line.lotCode)
    if (emptyLine) {
      const suggestion = direction === 'WAREHOUSE_TO_DISPLAY' ? nextBatch(product.productId, lines) : undefined
      setLines((current) => current.map((line) => line.id === emptyLine.id
        ? { ...line, batchId: suggestion?.id ?? null, lotCode: suggestion?.lotCode ?? '' } : line))
    } else if (lines.some((line) => line.productId === product.productId)) {
      if (!canAddLot(product.productId, lines)) {
        toast.error(`Sản phẩm ${product.sku} không còn lô khả dụng để thêm`)
        return
      }
      addLot(product.productId)
    }
    else {
      const blank = lines.find((line) => !line.productId)
      const suggestion = direction === 'WAREHOUSE_TO_DISPLAY' ? nextBatch(product.productId, lines) : undefined
      if (blank) setLines((current) => current.map((line) => line.id === blank.id
        ? { ...line, productId: product.productId, batchId: suggestion?.id ?? null, lotCode: suggestion?.lotCode ?? '' } : line))
      else setLines((current) => [...current, makeLine(product.productId, suggestion)])
    }
    setSearch('')
  }

  const create = useMutation({
    mutationFn: () => transfersService.create({ direction, note: note.trim(),
      lines: lines.map((line) => ({ batchId: line.batchId!, quantity: line.quantity })) }),
    onSuccess: (result) => {
      setConfirmOpen(false)
      toast.success(`Đã lập phiếu ${result.data.transferCode}`)
      void queryClient.invalidateQueries({ queryKey: ['stock'] })
      void queryClient.invalidateQueries({ queryKey: ['pos'] })
      navigate('/transfers', { replace: true })
    },
    onError: (error) => {
      setConfirmOpen(false)
      toast.error(getErrorMessage(error))
      void batchesQuery.refetch()
    },
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Lập phiếu điều chuyển" description="Chọn sản phẩm, lô thực tế và số lượng điều chuyển giữa kho với kệ trưng bày."
        breadcrumbs={[{ label: 'Phiếu điều chuyển hàng', to: '/transfers' }, { label: 'Lập phiếu' }]} />
      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <h2 className="text-sm font-bold text-ink">Thông tin phiếu</h2>
        <dl className="mt-4 grid gap-4 border-b border-line pb-4 sm:grid-cols-3">
          <div><dt className="text-xs font-semibold text-muted">Mã phiếu</dt><dd className="mt-1 text-sm font-semibold text-ink">Tự động sinh khi xác nhận</dd></div>
          <div><dt className="text-xs font-semibold text-muted">Ngày lập</dt><dd className="mt-1 text-sm font-semibold text-ink">{formatDateTime(createdAt)}</dd></div>
          <div><dt className="text-xs font-semibold text-muted">Người lập</dt><dd className="mt-1 text-sm font-semibold text-ink">{creator}</dd></div>
        </dl>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block min-w-0 text-xs font-semibold text-muted">Hướng điều chuyển
            <select className={`${inputClass} mt-1`} value={direction} onChange={(event) => {
              const next = event.target.value as TransferDirection
              setDirection(next)
              setLines((current) => current.map((line) => ({
                ...line,
                productId: batches.some((batch) => batch.productId === line.productId && eligible(batch, next))
                  ? line.productId : 0,
                batchId: null, lotCode: '',
              })))
            }}>
              {Object.entries(directionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block min-w-0 text-xs font-semibold text-muted">Ghi chú
            <textarea className={`${inputClass} mt-1 min-h-10 resize-y`} rows={1} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ghi chú cho phiếu điều chuyển (tùy chọn)" />
          </label>
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Button icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setLines((current) => [...current, makeLine()])}>Thêm sản phẩm</Button>
          <label className="relative min-w-64 flex-1">
            <span className="sr-only">Tìm tên sản phẩm, SKU hoặc quét mã vạch</span>
            <ScanLine className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input ref={scanRef} value={search} onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); scan() } }}
              list="transfer-products" placeholder="Tìm tên, SKU hoặc quét mã vạch rồi Enter (F2)"
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15" />
            <datalist id="transfer-products">{products.map((product) => <Fragment key={product.productId}>
              <option value={product.sku}>{product.productName}</option>
              {product.barcode && <option value={product.barcode}>{product.productName}</option>}
              <option value={product.productName}>{product.sku}</option>
            </Fragment>)}</datalist>
          </label>
        </div>
        {batchesQuery.error && <p role="alert" className="p-3 text-sm text-danger">{getErrorMessage(batchesQuery.error)}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] table-fixed border-collapse text-sm">
            <colgroup><col className="w-10" /><col className="w-[250px]" /><col className="w-[180px]" />
              <col className="w-[115px]" /><col className="w-[105px]" /><col className="w-[125px]" />
              <col className="w-[150px]" /><col className="w-12" /></colgroup>
            <thead><tr className="border-b border-line bg-accent-soft/60 text-left text-xs font-semibold text-muted">
              <th className="whitespace-nowrap px-2 py-2.5">STT</th><th className="whitespace-nowrap px-2 py-2.5">Sản phẩm &amp; SKU</th>
              <th className="whitespace-nowrap px-2 py-2.5">Mã lô</th><th className="whitespace-nowrap px-2 py-2.5">HSD</th>
              <th className="whitespace-nowrap px-2 py-2.5">SL kho</th><th className="whitespace-nowrap px-2 py-2.5">SL trưng bày</th>
              <th className="whitespace-nowrap px-2 py-2.5">SL điều chuyển</th><th className="whitespace-nowrap px-2 py-2.5">Xóa</th>
            </tr></thead>
            <tbody>
              {groups.map((group) => <Fragment key={group.key}>{group.lines.map((line, pos) => {
                const index = orderedLines.findIndex((item) => item.id === line.id)
                const batch = line.batchId ? batchById.get(line.batchId) : undefined
                const rowLocked = isProductCheckLocked(group.productId)
                const valid = lineValid(line)
                const candidates = candidatesFor(group.productId)
                const duplicate = Boolean(batch && lines.some((item) => item.id !== line.id && item.batchId === batch.id))
                return <tr key={line.id} className={`border-t border-line align-top ${rowLocked ? 'bg-neutral-soft/40 opacity-60' : ''}`}>
                  <td className="px-1 py-2 text-muted">{index + 1}</td>
                  {pos === 0 && <td rowSpan={group.lines.length} className="border-r border-line/60 px-1 py-2 align-top">
                    <select aria-label={`Sản phẩm dòng ${index + 1}`} className={inputClass} value={group.productId} disabled={rowLocked}
                      onChange={(event) => changeProduct(group.lines.map((item) => item.id), Number(event.target.value))}>
                      <option value={0}>Chọn sản phẩm</option>
                      {products.map((item) => {
                        const locked = isProductCheckLocked(item.productId)
                        return <option key={item.productId} value={item.productId} disabled={locked && item.productId !== group.productId}>
                          {item.sku} · {item.productName}{locked ? ' (Đang trong quá trình kiểm kê)' : ''}
                        </option>
                      })}
                    </select>
                    {rowLocked ? (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Đang trong quá trình kiểm kê
                        </span>
                      </div>
                    ) : group.productId > 0 && <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">{group.lines.length} lô</span>
                      {canAddLot(group.productId, lines) && <button type="button" onClick={() => addLot(group.productId)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-accent hover:underline">
                        <Plus className="size-3" aria-hidden="true" />Thêm lô
                      </button>}
                    </div>}
                  </td>}
                  <td className="px-1 py-2">
                    <input aria-label={`Mã lô dòng ${index + 1}`} role="combobox" aria-autocomplete="list"
                      list={`transfer-lots-${line.id}`} className={`${inputClass} font-mono ${!rowLocked && line.lotCode && !batch ? 'border-danger' : ''}`}
                      value={line.lotCode} disabled={!group.productId || rowLocked}
                      onChange={(event) => changeLot(line.id, group.productId, event.target.value)}
                      placeholder={direction === 'WAREHOUSE_TO_DISPLAY' ? 'Tìm lô theo FEFO' : 'Chọn lô thực tế'} />
                    <datalist id={`transfer-lots-${line.id}`}>
                      {candidates.map((candidate) => <option key={candidate.id} value={candidate.lotCode}>
                        HSD {formatDate(candidate.expDate)} · còn {formatNumber(sourceAvailable(candidate, direction))}
                      </option>)}
                    </datalist>
                    {!rowLocked && line.lotCode && !batch && <p className="mt-1 text-xs text-danger">Mã lô không hợp lệ cho sản phẩm hoặc hướng này</p>}
                    {!rowLocked && duplicate && <p className="mt-1 text-xs text-danger">Lô đã có trong phiếu</p>}
                  </td>
                  <td className="px-1 py-3">{batch ? formatDate(batch.expDate) : '—'}</td>
                  <td className="px-1 py-3">{batch ? formatNumber(batch.warehouseQty) : '—'}</td>
                  <td className="px-1 py-3">{batch ? formatNumber(batch.onHandQty !== undefined ? batch.onHandQty - batch.warehouseQty : batch.displayQty) : '—'}</td>
                  <td className="px-1 py-2"><input aria-label={`SL điều chuyển dòng ${index + 1}`} className={`${inputClass} ${rowLocked || valid || !line.batchId ? '' : 'border-danger'}`}
                    type="number" min={1} step={1} disabled={rowLocked} max={batch ? sourceAvailable(batch, direction) : undefined}
                    value={line.quantity} onChange={(event) => setLines((current) => current.map((item) => item.id === line.id
                      ? { ...item, quantity: Number(event.target.value) } : item))} />
                    {!rowLocked && batch && !valid && !duplicate && <p className="mt-1 text-xs text-danger">Tối đa {formatNumber(sourceAvailable(batch, direction))}</p>}
                  </td>
                  <td className="px-1 py-2"><button type="button" aria-label={`Xóa dòng ${index + 1}`}
                    onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}
                    className="rounded-lg p-1.5 text-muted hover:bg-danger-soft hover:text-danger">
                    <Trash2 className="size-4" aria-hidden="true" /></button></td>
                </tr>
              })}</Fragment>)}
              {lines.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-muted">Chưa có sản phẩm trong phiếu. Bấm Thêm sản phẩm hoặc tìm sản phẩm bằng thanh công cụ.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
          <p className="text-xs text-muted">{productCount} mặt hàng · {lines.length} dòng lô · {formatNumber(totalQuantity)} sản phẩm</p>
          <div className="flex w-full gap-2 sm:w-auto"><Button variant="secondary" onClick={() => navigate('/transfers')}>Hủy</Button>
            <Button disabled={!validLines || create.isPending} onClick={() => setConfirmOpen(true)}>Xác nhận điều chuyển</Button></div>
        </div>
      </section>
      <ConfirmDialog open={confirmOpen} title="Xác nhận lập phiếu điều chuyển?"
        message={`Điều chuyển ${formatNumber(totalQuantity)} sản phẩm thuộc ${productCount} mặt hàng (${directionLabels[direction]}). Tồn kho chỉ cập nhật sau khi xác nhận.`}
        confirmLabel="Xác nhận điều chuyển" loading={create.isPending}
        onConfirm={() => { if (validLines) create.mutate(); else setConfirmOpen(false) }} onCancel={() => setConfirmOpen(false)} />
    </div>
  )
}
