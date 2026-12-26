// CUS-05: modal cấu hình hạng thẻ lưu được, chặn ngưỡng sai và không lộ thông tin kỹ thuật.
import { expect, test } from '@playwright/test'
import { login, resetApp } from '../helpers'

test('Cấu hình hạng thẻ: báo lỗi ngưỡng sai tại ô, sửa đúng thì lưu và cập nhật thẻ hạng', async ({ page }) => {
  await resetApp(page)
  await login(page, 'admin')
  await page.goto('/loyalty')
  await expect(page.getByText('10,000 đ = 1 Điểm').or(page.getByText('10.000 đ = 1 Điểm'))).toBeVisible()
  await page.getByRole('button', { name: 'Chỉnh sửa mức Vàng' }).click()

  const dialog = page.getByRole('dialog', { name: 'Cấu hình tích điểm và hạng thẻ' })
  const goldSpend = dialog.locator('#spend-GOLD')
  await expect(goldSpend).toBeFocused()
  await expect(dialog).not.toContainText(/PUT|api\/v1|amountPerPoint|minSpend|COMPLETED|GOLD/)

  await goldSpend.fill('2000000')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(dialog.getByRole('alert')).toContainText(['Phải lớn hơn mức của hạng Bạc'])

  await goldSpend.fill('12000000')
  await dialog.locator('#discount-GOLD').fill('9')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Đã lưu cấu hình hạng thẻ')).toBeVisible()
  await expect(page.getByText(/Chi tiêu: > 12[.,]000[.,]000đ/)).toBeVisible()
  await expect(page.getByText('9%', { exact: true })).toBeVisible()
})
