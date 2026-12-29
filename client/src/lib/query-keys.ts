/** Khai báo tập trung query key cho TanStack Query (CLAUDE.md mục 4). */
export const queryKeys = {
  audit: {
    all: ['audit-logs'] as const,
    list: (params: object) => ['audit-logs', 'list', params] as const,
  },
  reports: {
    all: ['reports'] as const,
    report: (name: string, params: object) => ['reports', name, params] as const,
  },
  shifts: {
    all: ['shifts'] as const,
    current: ['shifts', 'current'] as const,
    list: (params: object) => ['shifts', 'list', params] as const,
    detail: (id: number | string) => ['shifts', 'detail', String(id)] as const,
  },
  promotions: {
    all: ['promotions'] as const,
    list: (params: object) => ['promotions', 'list', params] as const,
    detail: (id: number | string) => ['promotions', 'detail', String(id)] as const,
  },
  catalog: {
    all: ['catalog'] as const,
    categories: (params?: object) => ['catalog', 'categories', params ?? {}] as const,
    brands: (params?: object) => ['catalog', 'brands', params ?? {}] as const,
    forPromotions: ['catalog', 'for-promotions'] as const,
  },
  pos: {
    all: ['pos'] as const,
    products: (params: object) => ['pos', 'products', params] as const,
    lots: (productId: number) => ['pos', 'lots', productId] as const,
    drafts: ['pos', 'drafts'] as const,
    quote: (cart: object) => ['pos', 'quote', cart] as const,
  },
  orders: {
    all: ['orders'] as const,
    list: (params: object) => ['orders', 'list', params] as const,
    detail: (id: number | string) => ['orders', 'detail', String(id)] as const,
  },
  returns: {
    all: ['returns'] as const,
    list: (params: object) => ['returns', 'list', params] as const,
    detail: (id: number | string) => ['returns', 'detail', String(id)] as const,
    quote: (request: object) => ['returns', 'quote', request] as const,
    returnable: (orderId: number | string) => ['returns', 'returnable', String(orderId)] as const,
  },
  settings: {
    all: ['settings'] as const,
    store: ['settings', 'store'] as const,
  },
  users: {
    all: ['users'] as const,
    list: (params: object) => ['users', 'list', params] as const,
    summary: ['users', 'summary'] as const,
    detail: (idOrCode: number | string) => ['users', 'detail', String(idOrCode)] as const,
  },
  customers: {
    all: ['customers'] as const,
    list: (params: object) => ['customers', 'list', params] as const,
    summary: ['customers', 'summary'] as const,
    loyaltyConfig: ['customers', 'loyalty-config'] as const,
    byPhone: (phone: string) => ['customers', 'by-phone', phone] as const,
    detail: (id: number | string) => ['customers', 'detail', String(id)] as const,
  },
  suppliers: {
    all: ['suppliers'] as const,
    list: (params: object) => ['suppliers', 'list', params] as const,
    detail: (id: number | string) => ['suppliers', 'detail', String(id)] as const,
    products: (id: number | string) => ['suppliers', 'products', String(id)] as const,
  },
  purchaseOrders: {
    all: ['purchase-orders'] as const,
    list: (params: object) => ['purchase-orders', 'list', params] as const,
    detail: (id: number | string) => ['purchase-orders', 'detail', String(id)] as const,
    warnings: (lines: object) => ['purchase-orders', 'warnings', lines] as const,
  },
  stock: {
    all: ['stock'] as const,
    batches: (params: object) => ['stock', 'batches', params] as const,
    allBatches: (params: object) => ['stock', 'all-batches', params] as const,
    summary: ['stock', 'summary'] as const,
    product: (id: number | string) => ['stock', 'product', String(id)] as const,
    fefo: (code: string) => ['stock', 'fefo', code] as const,
  },
  inventoryChecks: {
    all: ['inventory-checks'] as const,
    assignees: ['inventory-checks', 'assignees'] as const,
    list: (params: object) => ['inventory-checks', 'list', params] as const,
    detail: (id: number | string) => ['inventory-checks', 'detail', String(id)] as const,
  },
  disposals: {
    all: ['disposals'] as const,
    list: (params: object) => ['disposals', 'list', params] as const,
    detail: (id: number | string) => ['disposals', 'detail', String(id)] as const,
  },
}
