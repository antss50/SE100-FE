import { expect, test } from '@playwright/test'
import { login, resetApp } from '../helpers'

const WRITE_BUTTONS = /Thêm danh mục|Thêm thương hiệu|Thêm sản phẩm|Tạo danh mục|Ngừng|Khôi phục|Lưu|Cập nhật|Xóa hình ảnh/

test.beforeEach(async ({ page }) => resetApp(page))

test('Thu ngân chỉ xem sản phẩm, danh mục, thương hiệu (PROD-01..03)', async ({ page }) => {
  await login(page, 'cashier01')
  await page.goto('/products')
  await expect(page.getByRole('cell', { name: /SKU-EL-ANR50/ })).toBeVisible()
  await expect(page.getByRole('button', { name: WRITE_BUTTONS })).toHaveCount(0)

  await page.getByRole('button', { name: 'Danh mục & Thương hiệu' }).click()
  await expect(page.getByText('Danh sách tra cứu, chỉ xem')).toBeVisible()
  await expect(page.getByRole('button', { name: WRITE_BUTTONS })).toHaveCount(0)
  await page.reload()

  await page.getByRole('button', { name: /^Xem chi tiết/ }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: /^Chi tiết sản phẩm/ })).toBeVisible()
  await expect(dialog.getByRole('button', { name: WRITE_BUTTONS })).toHaveCount(0)
  await expect(dialog.locator('input:enabled, select:enabled, textarea:enabled')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Đóng' }).last().click()
  await expect(dialog).toHaveCount(0)
})

test('Nhân viên kho vẫn thêm/sửa được sản phẩm và danh mục', async ({ page }) => {
  await login(page, 'inventory01')
  await page.goto('/products')
  await expect(page.getByRole('button', { name: 'Thêm sản phẩm mới' })).toBeVisible()
  await expect(page.getByRole('button', { name: '+ Thêm danh mục' })).toBeVisible()
  await page.getByRole('button', { name: /^Xem và cập nhật/ }).first().click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Lưu cập nhật sản phẩm' })).toBeEnabled()
})
