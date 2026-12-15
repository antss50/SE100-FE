import { expect, type Page } from '@playwright/test'
import { resetMockDb as resetBackendDb } from './backend-reset'

export const SEED_PASSWORD = 'Password@123'

/** Xóa dữ liệu mock và phiên đăng nhập, mở lại trang đăng nhập. */
export async function resetApp(page: Page): Promise<void> {
  await page.goto('/login')
  if (process.env.E2E_BACKEND) {
    // Chạy trên backend thật (playwright.backend.config.ts): nạp lại seed của backend
    resetBackendDb()
    await page.evaluate(() => localStorage.clear())
    await page.goto('/login')
    return
  }
  await page.waitForFunction(() => Boolean(window.__SE100_MOCK__))
  await page.evaluate(() => {
    localStorage.clear()
    window.__SE100_MOCK__?.reset()
  })
  await page.goto('/login')
}

export async function login(page: Page, username: string, password = SEED_PASSWORD): Promise<void> {
  await page.getByLabel('USERNAME').fill(username)
  await page.getByLabel('PASSWORD').fill(password)
  await page.getByRole('button', { name: /Xác Thực/ }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** Xóa phiên đăng nhập (giữ dữ liệu mock/backend) rồi mở lại trang đăng nhập, tránh race với /users/me. */
export async function logout(page: Page): Promise<void> {
  await page.goto('/login')
  await page.evaluate(() => localStorage.removeItem('se100_auth_session_v1'))
  await page.reload()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel('USERNAME')).toBeVisible()
}
