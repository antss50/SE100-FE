import { z } from 'zod'
import type { CreateUserResponseData, UserItem, UsersSummary } from '../../types/api'
import type { MockTransaction } from '../db'
import { MockHttpError, keywordOf, notFound, ok, paginate, parseBody, sameText } from '../http'
import type { MockRoute } from '../router'
import type { MockUser } from '../seed/users'
import { addDays, toDateOnly, toIsoLocal } from '../time'
import { toAuthUser } from './auth'

const createUserSchema = z.object({
  employeeCode: z.string().trim().optional(),
  username: z.string().trim().min(3, 'Tên đăng nhập tối thiểu 3 ký tự'),
  password: z.string().min(8, 'Mật khẩu tạm tối thiểu 8 ký tự'),
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên'),
  email: z.email('Email không hợp lệ'),
  phoneNumber: z.string().trim().regex(/^[0-9]{10,11}$/, 'Số điện thoại phải có 10–11 chữ số'),
  roleIds: z.array(z.number().int()).min(1, 'Chọn ít nhất 1 vai trò'),
})

const updateUserSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').optional(),
  email: z.email('Email không hợp lệ').optional(),
  phoneNumber: z.string().trim().regex(/^[0-9]{10,11}$/, 'Số điện thoại phải có 10–11 chữ số').optional(),
  jobTitle: z.string().trim().optional(),
})

const lockSchema = z.object({ reason: z.string().trim().optional() }).optional()

function findUser(users: MockUser[], idOrCode: string): MockUser {
  const found = users.find(
    (u) => String(u.id) === idOrCode || sameText(u.employeeCode, idOrCode) || sameText(u.username, idOrCode)
  )
  if (!found) throw notFound('USER_NOT_FOUND', 'Không tìm thấy tài khoản nhân viên')
  return found
}

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const round1 = (n: number) => Math.round(n * 10) / 10

function openShiftLabels(db: MockTransaction): Map<number, string> {
  const labels = new Map<number, string>()
  for (const shift of db.read('shifts')) {
    if (shift.status === 'OPEN') labels.set(shift.cashierId, `Đang mở ca từ ${shift.openedAt.slice(11, 16)}`)
  }
  return labels
}

/** Bỏ các trường trang trí trong seed (online, thiết bị, số liệu cố định); số liệu thật tính lại khi cần. */
function toListItem(u: MockUser, labels: Map<number, string>): UserItem {
  const { isOnline: _online, lastLoginDevice: _device, monthlyNetRevenue: _rev, monthlyCompletedOrders: _orders,
    monthlyReturnOrders: _returns, returnRatePercent: _rate, weeklyRevenue: _weekly, activityLogs: _logs,
    currentShiftLabel: _shift, ...rest } = u as MockUser & UserItem
  return { ...rest, currentShiftLabel: labels.get(u.id) }
}

/** Doanh thu trước làm tròn: đơn COMPLETED do người này thu − hoàn tiền của phiếu trả họ xử lý. */
function withPerformance(db: MockTransaction, item: UserItem, now: Date): UserItem {
  const monthStart = `${toDateOnly(now).slice(0, 7)}-01`
  const orders = db.read('orders').filter((o) => o.cashierId === item.id && o.status === 'COMPLETED' && o.completedAt)
  const returns = db.read('returns').filter((r) => r.processedBy === item.id && r.status === 'COMPLETED')
  const revenue = (o: (typeof orders)[number]) => o.totalAmount - (o.roundingAdjustment ?? 0)
  const refund = (r: (typeof returns)[number]) => r.totalRefundAmount - (r.roundingAdjustment ?? 0)
  const monthOrders = orders.filter((o) => (o.completedAt ?? '').slice(0, 10) >= monthStart)
  const monthReturns = returns.filter((r) => r.createdAt.slice(0, 10) >= monthStart)
  const weekly = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(now, i - 6)
    const date = toDateOnly(day)
    const amount =
      orders.filter((o) => (o.completedAt ?? '').slice(0, 10) === date).reduce((n, o) => n + revenue(o), 0) -
      returns.filter((r) => r.createdAt.slice(0, 10) === date).reduce((n, r) => n + refund(r), 0)
    return { day: WEEKDAYS[day.getDay()], date, amount, isPeak: false }
  })
  const peak = Math.max(...weekly.map((w) => w.amount))
  if (peak > 0) weekly.find((w) => w.amount === peak)!.isPeak = true
  return {
    ...item,
    monthlyNetRevenue: monthOrders.reduce((n, o) => n + revenue(o), 0) - monthReturns.reduce((n, r) => n + refund(r), 0),
    monthlyCompletedOrders: monthOrders.length,
    monthlyReturnOrders: monthReturns.length,
    returnRatePercent: monthOrders.length > 0 ? round1((monthReturns.length / monthOrders.length) * 100) : 0,
    weeklyRevenue: weekly,
  }
}

export const userRoutes: MockRoute[] = [
  {
    method: 'GET',
    path: '/users/me',
    handler: ({ db, user }) => ok(toAuthUser(db, user as MockUser), 'Lấy thông tin tài khoản thành công'),
  },
  {
    method: 'GET',
    path: '/users',
    permission: 'USER_MANAGE',
    handler: ({ db, query }) => {
      const kw = keywordOf(query)
      const role = query.get('role')
      const status = query.get('status')
      const items = db.read('users').filter(
        (u) =>
          (!kw ||
            [u.fullName, u.employeeCode, u.username, u.email, u.phoneNumber].some((v) =>
              v.toLowerCase().includes(kw)
            )) &&
          (!role || u.roles.includes(role)) &&
          (!status || u.status === status)
      )
      const labels = openShiftLabels(db)
      const page = paginate(items, query)
      return ok({ ...page, items: page.items.map((u) => toListItem(u, labels)) }, 'Lấy danh sách người dùng thành công')
    },
  },
  {
    method: 'POST',
    path: '/users',
    permission: 'USER_MANAGE',
    handler: ({ db, body }) => {
      const input = parseBody(createUserSchema, body)
      const users = db.read('users')
      const nextNumber = users.reduce((max, u) => Math.max(max, Number(/^NV(\d+)$/i.exec(u.employeeCode)?.[1] ?? 0)), 0) + 1
      const employeeCode = (input.employeeCode || `NV${String(nextNumber).padStart(4, '0')}`).toUpperCase()
      if (
        users.some(
          (u) =>
            sameText(u.username, input.username) ||
            sameText(u.employeeCode, employeeCode) ||
            sameText(u.email, input.email)
        )
      ) {
        throw new MockHttpError(409, 'USER_EXISTED', 'Tên đăng nhập, mã nhân viên hoặc email đã tồn tại')
      }
      const roles = db.read('roles').filter((r) => input.roleIds.includes(r.id))
      if (roles.length !== input.roleIds.length) {
        throw new MockHttpError(400, 'ROLE_NOT_FOUND', 'Vai trò không tồn tại')
      }
      const id = users.reduce((max, u) => Math.max(max, u.id), 0) + 1
      const created: MockUser = {
        id,
        employeeCode,
        username: input.username,
        fullName: input.fullName,
        email: input.email,
        phoneNumber: input.phoneNumber,
        status: 'ACTIVE',
        roles: roles.map((r) => r.roleCode),
        jobTitle: 'Nhân sự vận hành điểm bán',
        lastLoginAt: undefined,
        isOnline: false,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
      }
      db.write('users', [created, ...users])
      const passwords = db.read('passwords')
      passwords[String(id)] = input.password
      db.touch('passwords')
      const data: CreateUserResponseData = { id, employeeCode: created.employeeCode, username: created.username }
      return ok(data, 'Tạo tài khoản nhân viên thành công', 201)
    },
  },
  {
    method: 'GET',
    path: '/users/summary',
    permission: 'USER_MANAGE',
    handler: ({ db }) => {
      const users = db.read('users')
      const byRole: UsersSummary['byRole'] = {}
      for (const u of users) for (const role of u.roles) byRole[role] = (byRole[role] ?? 0) + 1
      const openShifts = db
        .read('shifts')
        .filter((s) => s.status === 'OPEN')
        .flatMap((s) => {
          const u = users.find((x) => x.id === s.cashierId)
          return u ? [{ userId: u.id, employeeCode: u.employeeCode, fullName: u.fullName, openedAt: s.openedAt }] : []
        })
      const data: UsersSummary = {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.status === 'ACTIVE').length,
        lockedUsers: users.filter((u) => u.status === 'LOCKED').length,
        byRole,
        openShiftCount: openShifts.length,
        openShifts,
      }
      return ok(data, 'Lấy số liệu tổng hợp nhân sự thành công')
    },
  },
  {
    method: 'GET',
    path: '/users/:idOrCode',
    permission: 'USER_MANAGE',
    handler: ({ db, params, now }) =>
      ok(withPerformance(db, toListItem(findUser(db.read('users'), params.idOrCode), openShiftLabels(db)), now)),
  },
  {
    method: 'PATCH',
    path: '/users/:id',
    permission: 'USER_MANAGE',
    handler: ({ db, params, body }) => {
      const input = parseBody(updateUserSchema, body)
      const users = db.read('users')
      const target = findUser(users, params.id)
      if (input.email && users.some((u) => u.id !== target.id && sameText(u.email, input.email))) {
        throw new MockHttpError(409, 'USER_EXISTED', 'Email đã được dùng cho tài khoản khác')
      }
      Object.assign(target, input)
      db.touch('users')
      return ok(target, 'Cập nhật thông tin nhân viên thành công')
    },
  },
  {
    method: 'POST',
    path: '/users/:id/lock',
    permission: 'USER_MANAGE',
    handler: ({ db, params, body, user, now }) => {
      const input = parseBody(lockSchema, body)
      const target = findUser(db.read('users'), params.id)
      if (target.id === user?.id) {
        throw new MockHttpError(422, 'AUTH_CANNOT_LOCK_SELF', 'Không thể tự khóa tài khoản của chính mình')
      }
      if (target.status === 'LOCKED') {
        throw new MockHttpError(409, 'USER_ALREADY_LOCKED', 'Tài khoản đã bị khóa')
      }
      target.status = 'LOCKED'
      target.lockReason = input?.reason || 'Tạm khóa bởi quản trị viên'
      target.lockedDate = toIsoLocal(now)
      target.isOnline = false
      db.touch('users')
      // Luật 52: khóa tài khoản thì thu hồi phiên ngay.
      db.write('sessions', db.read('sessions').filter((s) => s.userId !== target.id))
      return ok(target, 'Đã khóa tài khoản nhân viên')
    },
  },
  {
    method: 'POST',
    path: '/users/:id/unlock',
    permission: 'USER_MANAGE',
    handler: ({ db, params }) => {
      const target = findUser(db.read('users'), params.id)
      if (target.status !== 'LOCKED' && !target.lockedUntil) {
        throw new MockHttpError(409, 'USER_NOT_LOCKED', 'Tài khoản đang hoạt động')
      }
      target.status = 'ACTIVE'
      target.lockReason = undefined
      target.lockedDate = undefined
      target.lockedUntil = null
      target.failedLoginCount = 0
      db.touch('users')
      return ok(target, 'Đã mở khóa tài khoản nhân viên')
    },
  },
]
