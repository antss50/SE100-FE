import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../../app/store'
import { ApiClientError } from '../../lib/api-client'
import { queryKeys } from '../../lib/query-keys'
import { usersService } from '../../services/users.service'
import type { UserItem } from '../../types/api'
import { formatAnyDateTime, getInitials, getRoleBadgeMeta } from '../../utils/format'
import { CreateUserModal } from './CreateUserModal'
import { Pagination, toast } from '../../components/ui'
import { getErrorMessage } from '../../utils/error'

const PAGE_SIZE = 20

/** Thứ tự và màu của thanh phân bổ vai trò. */
const ROLE_SEGMENTS = [
  { code: 'ADMIN', label: 'ADMIN', color: '#9f311b' },
  { code: 'STORE_MANAGER', label: 'MGR', color: '#4b6036' },
  { code: 'INVENTORY_STAFF', label: 'INVENTORY', color: '#d37b2c' },
  { code: 'CASHIER', label: 'CASHIER', color: '#dfbeaa' },
] as const

export function UsersListPage() {
  const currentUserId = useAuthStore((s) => s.user?.id)
  const queryClient = useQueryClient()
  const [keyword, setKeyword] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const [isCreateOpen, setIsCreateOpen] = useState(false)

  const listParams = { keyword, role: roleFilter, status: statusFilter, page, pageSize: PAGE_SIZE }
  const listQuery = useQuery({
    queryKey: queryKeys.users.list(listParams),
    queryFn: () => usersService.getUsers(listParams),
  })
  const summaryQuery = useQuery({
    queryKey: queryKeys.users.summary,
    queryFn: () => usersService.getSummary(),
  })
  const users = listQuery.data?.data.items ?? []
  const totalItems = listQuery.data?.data.totalItems ?? 0
  const summary = summaryQuery.data?.data
  const isLoading = listQuery.isFetching || summaryQuery.isFetching
  const fetchUsers = () => void queryClient.invalidateQueries({ queryKey: queryKeys.users.all })
  const roleTotal = ROLE_SEGMENTS.reduce((n, r) => n + (summary?.byRole[r.code] ?? 0), 0)

  const handleToggleLock = async (user: UserItem) => {
    try {
      const updated = await usersService.toggleUserLock(user)
      toast.success(
        updated.status === 'LOCKED'
          ? `Đã tạm khóa tài khoản ${updated.fullName} (${updated.employeeCode})`
          : `Đã mở khóa tài khoản ${updated.fullName} (${updated.employeeCode})`
      )
      fetchUsers()
    } catch (err) {
      if (err instanceof ApiClientError) {
        toast.error(err.message)
      } else toast.error(getErrorMessage(err))
    }
  }

  const handleExportCsv = () => {
    const headers = ['Mã NV,Username,Họ tên,Email,SĐT,Vai trò,Trạng thái']
    const rows = users.map(
      (u) =>
        `${u.employeeCode},${u.username},"${u.fullName}",${u.email},${u.phoneNumber},${u.roles.join('|')},${u.status}`
    )
    const blob = new Blob(['\uFEFF' + [...headers, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'danh-sach-nhan-su-lumina.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Đã xuất danh sách nhân sự (CSV)')
  }


  return (
    <div className="space-y-6">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#221712] tracking-tight">
            Quản lý Tài khoản & Hồ sơ Nhân viên
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#7e6659]">
            Hệ thống Quản lý danh sách tài khoản, hồ sơ nhân sự, phân bổ ca & chi
            nhánh phụ trách trên toàn chuỗi boutique Lumina Cosmetics.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-white border border-[#e3d2c7] hover:bg-[#faf3ee] px-4 py-2.5 text-xs font-semibold text-[#543e33] shadow-2xs transition cursor-pointer"
          >
            <Download className="size-4 text-[#8c6b5b]" />
            <span>Xuất danh sách nhân sự</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#9f432b] hover:bg-[#87351f] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition cursor-pointer"
          >
            <UserPlus className="size-4" />
            <span>Tạo tài khoản nhân viên mới</span>
          </button>
        </div>
      </div>


      {/* 3 KPI Summary Cards */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#7b6255]">
              Tổng tài khoản nhân sự
            </span>
            <div className="size-9 rounded-xl bg-[#f9ece4] text-[#9f432b] grid place-items-center">
              <Users className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[#221712]">
              {summary?.totalUsers ?? '—'}
            </span>
            <span className="text-xs text-[#8a7062]">nhân sự</span>
          </div>
          <div className="mt-4 pt-3 border-t border-[#f3e6de] flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <span className="size-2 rounded-full bg-emerald-600" />
              {summary?.activeUsers ?? '—'} Hoạt động
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
              <span className="size-2 rounded-full bg-red-600" />
              {summary?.lockedUsers ?? '—'} Đã khóa
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#7b6255]">
              Phân bổ ma trận vai trò
            </span>
            <div className="size-9 rounded-xl bg-[#f9ece4] text-[#9f432b] grid place-items-center">
              <ShieldCheck className="size-4" />
            </div>
          </div>
          {/* Thanh phân bổ vai trò: độ rộng theo số người thật */}
          <div className="mt-5 h-2.5 w-full rounded-full bg-[#f4eae3] overflow-hidden flex">
            {roleTotal > 0 &&
              ROLE_SEGMENTS.map((r) => (
                <div
                  key={r.code}
                  className="h-full"
                  style={{ backgroundColor: r.color, width: `${((summary?.byRole[r.code] ?? 0) / roleTotal) * 100}%` }}
                  title={`${summary?.byRole[r.code] ?? 0} ${r.code}`}
                />
              ))}
          </div>
          <div className="mt-4 pt-3 border-t border-[#f3e6de] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5e483d]">
            {ROLE_SEGMENTS.map((r) => (
              <span key={r.code} className="inline-flex items-center gap-1">
                <span className="size-2 rounded-xs" style={{ backgroundColor: r.color }} />
                <strong>{summary ? (summary.byRole[r.code] ?? 0) : '—'}</strong> {r.label}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#ead9ce] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#7b6255]">
              Nhân sự đang mở ca
            </span>
            <div className="size-9 rounded-xl bg-[#f9ece4] text-[#9f432b] grid place-items-center">
              <Clock className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-3xl font-extrabold text-[#221712]">{summary?.openShiftCount ?? '—'}</span>
            <span className="text-xs font-semibold text-emerald-700">Đang mở ca</span>
          </div>
          <div className="mt-4 pt-3 border-t border-[#f3e6de] text-xs text-[#6e564a] truncate">
            {summary && summary.openShifts.length > 0
              ? summary.openShifts.map((s) => `${s.fullName} (từ ${s.openedAt.slice(11, 16)})`).join(', ')
              : 'Chưa có thu ngân nào mở ca'}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="size-4 text-[#9a7e70] absolute left-4 top-3.5" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value)
              setPage(1)
            }}
            placeholder="Tìm theo Họ tên, Email, SĐT hoặc Mã NV (VD: NV0003, NV0002)..."
            className="w-full rounded-2xl bg-white border border-[#ead9ce] pl-11 pr-4 py-2.5 text-xs text-[#2b1d16] placeholder:text-[#a3897c] outline-none focus:border-[#b4533c]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-2xl bg-white border border-[#ead9ce] px-4 py-2.5 text-xs font-medium text-[#3b2920] outline-none focus:border-[#b4533c]"
          >
            <option value="ALL">Tất cả vai trò</option>
            <option value="ADMIN">ADMIN (Chủ cửa hàng)</option>
            <option value="STORE_MANAGER">STORE_MANAGER (Quản lý)</option>
            <option value="INVENTORY_STAFF">INVENTORY_STAFF (Kho & FEFO)</option>
            <option value="CASHIER">CASHIER (Thu ngân)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            className="rounded-2xl bg-white border border-[#ead9ce] px-4 py-2.5 text-xs font-medium text-[#3b2920] outline-none focus:border-[#b4533c]"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang hoạt động (ACTIVE)</option>
            <option value="LOCKED">Tạm khóa (LOCKED)</option>
          </select>

          <button
            type="button"
            onClick={fetchUsers}
            title="Làm mới danh sách"
            aria-label="Làm mới danh sách"
            className="rounded-2xl bg-white border border-[#ead9ce] p-2.5 text-[#6e5549] hover:bg-[#faf3ee] cursor-pointer"
          >
            <RefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Staff Table Card */}
      <div className="rounded-3xl bg-white border border-[#ead9ce] shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-[#f1e4dc] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-bold text-[#221712]">
              Danh sách hồ sơ nhân viên
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#fbeae2] text-[#9f432b] text-[11px] font-bold">
              {totalItems} hồ sơ
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm font-normal text-ink">
            <thead>
              <tr className="border-b border-line bg-accent-soft/60 text-xs font-semibold text-muted">
                <th className="whitespace-nowrap px-4 py-3">Nhân viên</th>
                <th className="whitespace-nowrap px-4 py-3">Email &amp; điện thoại</th>
                <th className="whitespace-nowrap px-4 py-3">Vai trò</th>
                <th className="whitespace-nowrap px-4 py-3">Trạng thái &amp; bảo mật</th>
                <th className="whitespace-nowrap px-4 py-3">Đăng nhập / ca trực</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {users.map((staff) => {
                const primaryRole = staff.roles[0] || 'CASHIER'
                const roleMeta = getRoleBadgeMeta(primaryRole)
                const isLocked = staff.status === 'LOCKED'

                return (
                  <tr
                    key={staff.id}
                    className="group transition hover:bg-card"
                  >
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="relative shrink-0">
                          <div
                            className={`grid size-9 place-items-center rounded-full border text-xs font-semibold ${
                              isLocked
                                ? 'border-stone-200 bg-stone-100 text-stone-600'
                                : 'border-line bg-accent-soft/60 text-accent'
                            }`}
                          >
                            {getInitials(staff.fullName)}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white ${
                              isLocked ? 'bg-danger' : 'bg-success'
                            }`}
                          />
                        </div>
                        <div>
                          <Link
                            to={`/users/${staff.employeeCode}`}
                            className="block font-medium text-ink transition hover:text-accent"
                          >
                            {staff.fullName}
                          </Link>
                          <p className="mt-0.5 font-mono text-xs text-muted">
                            Mã NV:{' '}
                            <span className="font-medium text-ink-soft">
                              {staff.employeeCode}
                            </span>{' '}
                            · @{staff.username}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-ink">{staff.email}</p>
                      <p className="mt-0.5 font-mono text-xs text-muted">
                        {staff.phoneNumber}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${roleMeta.bgClass} ${roleMeta.textClass}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${roleMeta.dotClass}`}
                        />
                        {roleMeta.label}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      {isLocked ? (
                        <div>
                          <span className="inline-flex items-center gap-1.5 font-medium text-danger">
                            <Lock className="size-3.5" />
                            <span>
                              {staff.lockReason || 'Tạm khóa bảo mật'}
                            </span>
                          </span>
                          {staff.lockedDate && (
                            <p className="mt-0.5 text-xs text-muted">
                              Khóa ngày: {formatAnyDateTime(staff.lockedDate)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-success">
                          <CheckCircle2 className="size-3.5" />
                          <span>Đang hoạt động</span>
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-ink">
                        {staff.lastLoginAt ? formatAnyDateTime(staff.lastLoginAt) : 'Chưa đăng nhập'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                        {staff.currentShiftLabel && (
                          <span className="size-1.5 rounded-full bg-accent-bright" />
                        )}
                        <span>{staff.currentShiftLabel ?? 'Không trong ca'}</span>
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/users/${staff.employeeCode}`}
                          title="Xem chi tiết hoạt động nhân viên"
                          className="rounded-xl p-2 text-muted transition hover:bg-accent-soft/60 hover:text-ink"
                        >
                          <Eye className="size-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            toast.info(
                              `Đã gửi yêu cầu đặt lại mật khẩu mặc định cho ${staff.fullName} (${staff.employeeCode})`
                            )
                          }
                          title="Đặt lại mật khẩu"
                          className="cursor-pointer rounded-xl p-2 text-muted transition hover:bg-accent-soft/60 hover:text-ink"
                        >
                          <RefreshCw className="size-4" />
                        </button>
                        {staff.id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => handleToggleLock(staff)}
                          title={
                            isLocked
                              ? 'Mở khóa tài khoản'
                              : 'Khóa tài khoản tạm thời'
                          }
                          className="cursor-pointer rounded-xl p-2 text-muted transition hover:bg-danger-soft hover:text-danger"
                        >
                          {isLocked ? (
                            <Unlock className="size-4 text-warning" />
                          ) : (
                            <Ban className="size-4" />
                          )}
                        </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}

              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-xs text-[#8a7062]"
                  >
                    Không tìm thấy hồ sơ nhân viên nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination page={page} pageSize={PAGE_SIZE} totalItems={totalItems} onPageChange={setPage} unit="nhân sự" />
      </div>

      <CreateUserModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          toast.success('Tạo tài khoản nhân viên mới thành công')
          fetchUsers()
        }}
      />
    </div>
  )
}
