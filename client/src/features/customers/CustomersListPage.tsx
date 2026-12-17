import { useQuery } from '@tanstack/react-query'
import {
  Award,
  Download,
  Gift,
  Plus,
  RefreshCw,
  Search,
  UserMinus,
  Users,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '../../app/usePermission'
import { Pagination } from '../../components/ui'
import { queryKeys } from '../../lib/query-keys'
import { customersService } from '../../services/customers.service'
import {
  formatCurrency,
  formatNumber,
  getInitials,
  getTierBadgeStyle,
} from '../../utils/format'

const PAGE_SIZE = 20

/** Số liệu thẻ tổng quan: hiện "—" khi chưa tải xong. */
const statText = (value: number | undefined) => (value === undefined ? '—' : formatNumber(value))

export function CustomersListPage() {
  const [keyword, setKeyword] = useState('')
  const [tierId, setTierId] = useState<number | undefined>(undefined)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [sortBy, setSortBy] = useState('SPENT_DESC')
  const [page, setPage] = useState(1)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const canSeeRevenue = useCan('REPORT_REVENUE')

  const listParams = {
    keyword,
    tierId,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    sortBy,
    page,
    pageSize: PAGE_SIZE,
  }
  const listQuery = useQuery({
    queryKey: queryKeys.customers.list(listParams),
    queryFn: () => customersService.getCustomers(listParams),
  })
  const summaryQuery = useQuery({
    queryKey: queryKeys.customers.summary,
    queryFn: () => customersService.getSummary(),
  })
  const customers = listQuery.data?.data.items ?? []
  const totalItems = listQuery.data?.data.totalItems ?? 0
  const summary = summaryQuery.data?.data
  const isLoading = listQuery.isFetching || summaryQuery.isFetching
  const refresh = () => {
    void listQuery.refetch()
    void summaryQuery.refetch()
  }
  const updatedAt = listQuery.dataUpdatedAt
    ? new Date(listQuery.dataUpdatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    : '—'

  // Keyboard shortcut `/` to focus search input (as shown in UI tip banner)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const handleExportCsv = () => {
    const headers = [
      'Mã KH,Họ tên,Số điện thoại,Email,Hạng thẻ,Điểm thưởng,Tổng chi tiêu,Trạng thái',
    ]
    const rows = customers.map(
      (c) =>
        `${c.customerCode},"${c.fullName}",${c.phoneNumber},${c.email || ''},${c.tier?.tierName || ''},${c.rewardPoints},${c.totalSpent},${c.status}`
    )
    const blob = new Blob(['\uFEFF' + [...headers, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'danh-sach-khach-hang-lumina.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#221712] tracking-tight">
            Quản lý khách hàng
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#7e6659]">
            Quản lý hồ sơ hội viên, theo dõi hạng tích lũy, điểm thưởng khả dụng
            và lịch sử chi tiêu khách hàng tại cửa hàng.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-[#f7ede6] hover:bg-[#efe0d5] border border-[#e5d2c6] px-4 py-2.5 text-xs font-semibold text-[#4c372d] transition cursor-pointer"
          >
            <Download className="size-4 text-[#8c6b5b]" />
            <span>Xuất dữ liệu</span>
          </button>
          <Link
            to="/customers/new"
            className="inline-flex items-center gap-2 rounded-xl bg-[#9a462d] hover:bg-[#823821] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition"
          >
            <Plus className="size-4" />
            <span>Thêm khách hàng</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8c7265]">
                TỔNG KHÁCH HÀNG
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#9a462d]">
                {statText(summary?.totalCustomers)}
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-[#fbeae2] text-[#9a462d] grid place-items-center">
              <Users className="size-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs">
            {summary?.growthPercent !== null && summary?.growthPercent !== undefined && (
              <span className="px-2 py-0.5 rounded-full bg-[#fde8e0] text-[#b4482a] font-mono text-[11px] font-bold">
                ↗ +{summary.growthPercent.toLocaleString('vi-VN')}%
              </span>
            )}
            <span className="text-[#8a7062]">
              {summary
                ? summary.growthPercent !== null
                  ? 'so với đầu tháng'
                  : `${formatNumber(summary.newThisMonth)} khách mới trong tháng`
                : 'Đang tải…'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8c7265]">
                HỘI VIÊN VIP (VÀNG & KIM CƯƠNG)
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#221712]">
                {statText(summary?.vipCustomers)}
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-[#faf0e4] text-[#9c6b36] grid place-items-center">
              <Award className="size-5" />
            </div>
          </div>
          <p className="mt-4 text-xs text-[#7c6255] flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#9c6b36]" />
            <span>
              {canSeeRevenue && summary?.vipRevenueSharePercent !== null && summary?.vipRevenueSharePercent !== undefined
                ? `Chiếm ${summary.vipRevenueSharePercent.toLocaleString('vi-VN')}% doanh thu 30 ngày`
                : 'Hạng Vàng và Kim Cương'}
            </span>
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8c7265]">
                ĐIỂM THƯỞNG KHẢ DỤNG
              </p>
              <p className="mt-2 font-mono text-2xl sm:text-3xl font-extrabold text-[#221712]">
                {statText(summary?.totalRewardPoints)}{' '}
                <span className="text-xs font-normal text-[#8a7062]">pts</span>
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-[#f7ede4] text-[#8d5c3b] grid place-items-center">
              <Gift className="size-5" />
            </div>
          </div>
          <p className="mt-4 text-xs text-[#7c6255]">
            Giá trị quy đổi ~ {summary ? formatCurrency(summary.rewardPointsValue) : '—'}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8c7265]">
                NGỪNG HOẠT ĐỘNG
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-red-700">
                {statText(summary?.inactiveCustomers)}{' '}
                <span className="text-xs font-normal text-red-600">khách</span>
              </p>
            </div>
            <div className="size-11 rounded-2xl bg-red-50 text-red-600 grid place-items-center">
              <UserMinus className="size-5" />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter((prev) => (prev === 'INACTIVE' ? 'ALL' : 'INACTIVE'))
              setPage(1)
            }}
            className="mt-4 text-left text-xs font-bold text-red-700 hover:underline cursor-pointer"
          >
            {statusFilter === 'INACTIVE'
              ? '← Xem lại tất cả khách hàng'
              : 'Xem danh sách cần liên hệ →'}
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-2xl bg-white border border-[#ead9ce] p-3 flex flex-col lg:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="size-4 text-[#9a7e70] absolute left-3.5 top-3" />
          <input
            ref={searchInputRef}
            type="text"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo tên, SĐT hoặc mã khách hàng (KH0001)..."
            className="w-full rounded-xl bg-[#faf3ee] border border-transparent focus:border-[#b4533c] focus:bg-white pl-10 pr-4 py-2 text-xs text-[#221712] outline-none transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tierId ?? ''}
            onChange={(e) => {
              const v = e.target.value
              setTierId(v ? Number(v) : undefined)
              setPage(1)
            }}
            className="rounded-xl bg-[#faf3ee] border border-[#ebd9ce] px-3.5 py-2 text-xs font-medium text-[#3b2920] outline-none"
          >
            <option value="">Tất cả hạng (Đồng, Bạc, Vàng, Kim Cương)</option>
            <option value="1">Hạng Đồng (BRONZE)</option>
            <option value="2">Hạng Bạc (SILVER)</option>
            <option value="3">Hạng Vàng (GOLD)</option>
            <option value="4">Hạng Kim Cương (DIAMOND)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-xl bg-[#faf3ee] border border-[#ebd9ce] px-3.5 py-2 text-xs font-medium text-[#3b2920] outline-none"
          >
            <option value="ALL">Trạng thái (Tất cả)</option>
            <option value="ACTIVE">Đang hoạt động (ACTIVE)</option>
            <option value="INACTIVE">Ngừng hoạt động (INACTIVE)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value)
              setPage(1)
            }}
            className="rounded-xl bg-[#faf3ee] border border-[#ebd9ce] px-3.5 py-2 text-xs font-medium text-[#3b2920] outline-none"
          >
            <option value="SPENT_DESC">Chi tiêu / Điểm (Cao đến thấp)</option>
            <option value="SPENT_ASC">Chi tiêu (Thấp đến cao)</option>
            <option value="POINTS_DESC">Điểm khả dụng (Cao đến thấp)</option>
          </select>

          <button
            type="button"
            onClick={refresh}
            title="Làm mới"
            aria-label="Làm mới"
            className="rounded-xl bg-[#faf3ee] border border-[#ebd9ce] p-2 text-[#6e5549] hover:bg-[#f2e4da] cursor-pointer"
          >
            <RefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Customers Table */}
      <div className="rounded-3xl bg-white border border-[#ead9ce] shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm font-normal text-ink">
            <thead>
              <tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted">
                <th className="whitespace-nowrap px-4 py-3">Mã khách hàng</th>
                <th className="whitespace-nowrap px-4 py-3">Khách hàng</th>
                <th className="whitespace-nowrap px-4 py-3">Số điện thoại</th>
                <th className="whitespace-nowrap px-4 py-3">Hạng thành viên</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Điểm khả dụng</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Tổng chi tiêu</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {customers.map((cus) => {
                const tierStyle = getTierBadgeStyle(cus.tier?.tierCode)
                const isInactive = cus.status === 'INACTIVE'

                return (
                  <tr
                    key={cus.id}
                    className="group transition hover:bg-card"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-accent">
                      <Link
                        to={`/customers/${cus.customerCode}`}
                        className="hover:underline"
                      >
                        {cus.customerCode}
                      </Link>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-accent-soft/60 text-xs font-semibold text-accent">
                          {getInitials(cus.fullName)}
                        </div>
                        <div>
                          <Link
                            to={`/customers/${cus.customerCode}`}
                            className="block font-medium text-ink transition hover:text-accent"
                          >
                            {cus.fullName}
                          </Link>
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink">
                      {cus.phoneNumber}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tierStyle.bgClass} ${tierStyle.textClass} ${tierStyle.borderClass}`}
                      >
                        <span>{tierStyle.icon}</span>
                        <span>{tierStyle.label}</span>
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-ink">
                      {formatNumber(cus.rewardPoints)}{' '}
                      <span className="text-xs font-normal text-muted">
                        pts
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-accent">
                      {formatCurrency(cus.totalSpent)}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {isInactive ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold text-danger">
                          <span className="size-1.5 rounded-full bg-danger" />
                          Ngừng HĐ
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft/60 px-2.5 py-0.5 text-xs font-semibold text-ink-soft">
                          <span className="size-1.5 rounded-full bg-accent" />
                          Đang HĐ
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}

              {listQuery.isPending && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-muted">
                    Đang tải danh sách khách hàng…
                  </td>
                </tr>
              )}

              {listQuery.isError && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-danger">
                    Không tải được danh sách khách hàng. Bấm nút làm mới để thử lại.
                  </td>
                </tr>
              )}

              {!listQuery.isError && !listQuery.isPending && customers.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-muted"
                  >
                    Không tìm thấy khách hàng nào khớp với tiêu chí tra cứu.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination page={page} pageSize={PAGE_SIZE} totalItems={totalItems} onPageChange={setPage} unit="khách hàng" />
      </div>

      {/* Bottom Tip Banner */}
      <div className="rounded-2xl bg-[#f7ede6] border border-[#e8d5c8] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-xl bg-white text-[#9a462d] grid place-items-center font-bold shadow-2xs">
            ▽
          </div>
          <div>
            <p className="font-bold text-[#221712]">Mẹo tìm kiếm nhanh</p>
            <p className="text-[#785f52]">
              Sử dụng phím tắt{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#dcc6b8] font-mono text-[11px] font-bold">
                /
              </kbd>{' '}
              để kích hoạt thanh tìm kiếm khách hàng mọi lúc khi đứng quầy POS.
            </p>
          </div>
        </div>
        <span className="font-mono text-[11px] text-[#8d7467]">
          Dữ liệu cập nhật lúc {updatedAt}
        </span>
      </div>
    </div>
  )
}
