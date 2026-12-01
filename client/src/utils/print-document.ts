import { printReceipt } from '../features/pos/receipt'
import { formatDateTime } from './format'

type Detail = [label: string, value: string | number | null | undefined]

export interface PrintableDocument {
  title: string
  code: string
  details: Detail[]
  columns: string[]
  rows: Array<Array<string | number | null | undefined>>
  totals?: Detail[]
  notes?: Detail[]
}

const escapeHtml = (value: string | number | null | undefined) =>
  String(value ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const styles = `
  @page{size:A4;margin:14mm}
  body{font:12px Arial,sans-serif;color:#111;margin:0}
  h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 8px}
  .code{font-weight:bold;margin:0 0 16px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;margin:12px 0 18px}
  .meta div,.total div{break-inside:avoid}.label{color:#555;margin-right:5px}
  table{width:100%;border-collapse:collapse;margin:12px 0;font-size:11px}th,td{border:1px solid #bbb;padding:6px;text-align:left;vertical-align:top}
  th{background:#eee}tr{break-inside:avoid}.total{border-top:1px solid #555;margin-top:12px;padding-top:8px;text-align:right}
  .total div{margin:4px 0}.notes{margin-top:16px;white-space:pre-wrap}.printed{margin-top:20px;color:#666;font-size:10px}
`

const detailHtml = ([label, value]: Detail) => `<div><span class="label">${escapeHtml(label)}:</span><strong>${escapeHtml(value)}</strong></div>`

export function buildDocumentHtml(document: PrintableDocument): string {
  const headers = document.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')
  const rows = document.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(document.title)} ${escapeHtml(document.code)}</title><style>${styles}</style></head><body>
    <h1>${escapeHtml(document.title)}</h1><p class="code">${escapeHtml(document.code)}</p>
    <div class="meta">${document.details.map(detailHtml).join('')}</div>
    <table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>
    ${document.totals?.length ? `<div class="total">${document.totals.map(detailHtml).join('')}</div>` : ''}
    ${document.notes?.length ? `<div class="notes">${document.notes.map(detailHtml).join('')}</div>` : ''}
    <p class="printed">In lúc ${escapeHtml(formatDateTime(new Date().toISOString()))}</p>
  </body></html>`
}

export function printDocument(document: PrintableDocument): boolean {
  return printReceipt(buildDocumentHtml(document))
}

/** In phần báo cáo đang hiển thị, giữ đúng bảng và số liệu mà tài khoản được phép xem. */
export function printReport(panel: HTMLElement, title: string, fromDate: string, toDate: string): boolean {
  const copy = panel.cloneNode(true) as HTMLElement
  copy.querySelectorAll('button,input,select,[role="alert"],section[aria-label="Bộ lọc báo cáo"]').forEach((node) => node.remove())
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${styles}
    body{font-size:11px}section{margin:12px 0;break-inside:avoid}section:has(table){break-inside:auto}
    table{margin:6px 0}svg{max-width:100%;height:auto}.sr-only{display:none}
    .grid{display:flex;flex-wrap:wrap;gap:12px}.grid>div{flex:1 1 180px}
    [class*="text-right"]{text-align:right}p{margin:4px 0}h3{font-size:13px;margin:12px 0 6px}
  </style></head><body><h1>Báo cáo ${escapeHtml(title)}</h1>
    <p>Từ ${escapeHtml(fromDate)} đến ${escapeHtml(toDate)}</p>
    ${copy.innerHTML}<p class="printed">In lúc ${escapeHtml(formatDateTime(new Date().toISOString()))}</p></body></html>`
  return printReceipt(html)
}
