import { ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PropsWithChildren } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '../app/store'
import { EmptyState, LoadingState } from '../components/ui/Feedback'
import { hasPermission, type PermissionRequirement } from '../domain/permissions'
import { usersService } from '../services/users.service'
import { homePathFor } from './nav-config'

/** Chưa đăng nhập thì về `/login` (nhớ trang đang mở để quay lại). */
export function RequireAuth({ children }: PropsWithChildren) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [permissionsReady, setPermissionsReady] = useState(false)
  const location = useLocation()

  useEffect(() => {
    if (!isAuthenticated) return
    let active = true
    // Quyền vai trò có thể thay đổi sau khi phiên được lưu; lấy lại trước khi dựng sidebar.
    void usersService.getMe()
      .then((response) => {
        if (active) useAuthStore.getState().updateUser(response.data)
      })
      .catch(() => {
        // Khi mất kết nối, tiếp tục dùng thông tin phiên đã lưu.
      })
      .finally(() => {
        if (active) setPermissionsReady(true)
      })
    return () => { active = false }
  }, [isAuthenticated])

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (!permissionsReady) return <LoadingState label="Đang cập nhật quyền truy cập..." />
  return <>{children}</>
}

export function ForbiddenPage() {
  return (
    <section className="mx-auto my-8 max-w-xl rounded-2xl border border-line bg-white">
      <EmptyState
        icon={ShieldAlert}
        title="Bạn không có quyền truy cập chức năng này"
        description="Liên hệ quản trị viên nếu bạn cần được cấp quyền."
        action={
          <Link to="/" className="text-sm font-semibold text-accent hover:underline">
            Về trang chính
          </Link>
        }
      />
    </section>
  )
}

/** Bọc route theo quyền; thiếu quyền thì hiện trang 403. */
export function RequirePermission({ permission, children }: PropsWithChildren<{ permission?: PermissionRequirement }>) {
  const permissions = useAuthStore((s) => s.user?.permissions)
  if (!hasPermission(permissions, permission)) return <ForbiddenPage />
  return <>{children}</>
}

/**
 * Trang `/`: có quyền dashboard thì hiện dashboard, không thì chuyển tới mục đầu tiên
 * được phép (ví dụ thu ngân về POS).
 */
export function HomeGate({ permission, children }: PropsWithChildren<{ permission: PermissionRequirement }>) {
  const permissions = useAuthStore((s) => s.user?.permissions) ?? []
  if (hasPermission(permissions, permission)) return <>{children}</>
  const home = homePathFor(permissions)
  return home && home !== '/' ? <Navigate to={home} replace /> : <ForbiddenPage />
}
