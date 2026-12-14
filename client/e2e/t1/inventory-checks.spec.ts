import { expect, test, type Page } from '@playwright/test'
import { login, resetApp } from '../helpers'

async function switchUser(page: Page, username: string) {
  await page.evaluate(() => localStorage.removeItem('se100_auth_session_v1'))
  await page.goto('/login')
  await login(page, username)
}

async function browserBatch(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => /^se100_mock_batches_v\d+$/.test(item))
    const batches = JSON.parse(localStorage.getItem(key!) || '[]') as { lotCode: string; onHandQty: number; warehouseQty: number; lockedByCheckId: number | null }[]
    return batches.find((item) => item.lotCode === 'LOT-YSL-2481')!
  })
}

test('quản lý lên lịch, nhân viên hủy phiếu A và hoàn tất phiếu B trên cùng lịch', async ({ page }) => {
  test.setTimeout(120_000)
  await resetApp(page)
  await login(page, 'manager01')
  await page.goto('/inventory-checks')
  await expect(page.getByRole('tab', { name: 'Lịch kiểm kê' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('table')).not.toContainText('CHK')
  await page.getByRole('button', { name: 'Lên lịch kiểm kê' }).click()
  await expect(page.getByRole('heading', { name: 'Lên lịch kiểm kê' })).toBeVisible()
  await page.getByLabel('Ghi chú phạm vi').fill('Kiểm kê E2E')
  const lot = page.getByRole('checkbox', { name: 'Chọn lô LOT-YSL-2481' })
  await lot.check()
  await page.getByRole('button', { name: 'Lên lịch kiểm kê' }).last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Lên lịch kiểm kê' }).click()
  await expect(page).toHaveURL(/\/inventory-checks\/\d+$/)
  const scheduleUrl = page.url()
  const scheduleCode = (await page.getByRole('heading', { name: /Lịch kiểm kê SCH/ }).innerText()).split(' ').at(-1)!
  const before = await browserBatch(page)
  expect(before.lockedByCheckId).toBeNull()
  await expect(page.getByText('Lịch chưa chụp tồn và chưa khóa hàng.')).toBeVisible()

  await switchUser(page, 'inventory01')
  await page.goto(scheduleUrl)
  await page.getByRole('button', { name: 'Lập phiếu' }).click()
  await expect(page.getByRole('dialog')).toContainText('chụp tồn hệ thống và khóa hàng')
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận bắt đầu' }).click()
  await expect(page.getByRole('heading', { name: /Phiếu kiểm kê CHK/ })).toBeVisible()
  const firstCheckCode = (await page.getByRole('heading', { name: /Phiếu kiểm kê CHK/ }).innerText()).split(' ').at(-1)!
  expect((await browserBatch(page)).lockedByCheckId).toBeTruthy()
  await expect(page.getByText(/dòng đang kiểm/)).toBeVisible()
  await page.getByRole('button', { name: 'Hủy phiếu' }).click()
  await page.getByPlaceholder('Lý do hủy').fill('Sai phạm vi đếm')
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy phiếu' }).click()
  await expect(page.getByText('Đã hủy', { exact: true })).toBeVisible()
  expect((await browserBatch(page)).lockedByCheckId).toBeNull()
  expect((await browserBatch(page)).warehouseQty).toBe(before.warehouseQty)

  await page.goto(scheduleUrl)
  await expect(page.getByText('Sai phạm vi đếm')).toBeVisible()
  await page.getByRole('button', { name: 'Lập phiếu' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận bắt đầu' }).click()
  const secondCheckCode = (await page.getByRole('heading', { name: /Phiếu kiểm kê CHK/ }).innerText()).split(' ').at(-1)!
  expect(secondCheckCode).not.toBe(firstCheckCode)
  expect((await browserBatch(page)).lockedByCheckId).toBeTruthy()
  const count = page.getByRole('textbox', { name: /Số đếm thực tế lô/ }).first()
  const snapshot = Number((await page.getByRole('table').locator('tbody tr').first().locator('td').nth(5).innerText()).replaceAll(',', ''))
  await count.fill(String(snapshot - 1))
  await page.getByRole('button', { name: 'Hoàn tất kiểm kê' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hoàn tất kiểm kê' }).click()
  await expect(page.getByText('Hoàn tất', { exact: true }).first()).toBeVisible()
  expect((await browserBatch(page)).lockedByCheckId).toBeNull()
  expect((await browserBatch(page)).warehouseQty).toBe(before.warehouseQty - 1)

  await page.goto(scheduleUrl)
  await expect(page.getByRole('heading', { name: `Lịch kiểm kê ${scheduleCode}` })).toBeVisible()
  await expect(page.getByText(firstCheckCode)).toBeVisible()
  await expect(page.getByText(secondCheckCode)).toBeVisible()
  await switchUser(page, 'manager01')
  await page.goto('/inventory-checks')
  await page.getByRole('tab', { name: 'Phiếu kiểm kê' }).click()
  await expect(page.getByRole('table')).toContainText(firstCheckCode)
  await expect(page.getByRole('table')).toContainText(secondCheckCode)
  await expect(page.getByRole('table')).toContainText(scheduleCode)
})

