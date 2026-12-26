import { expect, test } from '@playwright/test'
import { login, resetApp } from '../helpers'

const SERUM = 'Serum Phục Hồi Ban Đêm ANR 50ml'

test.beforeEach(async ({ page }) => {
  await resetApp(page)
  await login(page, 'cashier01')
  await page.goto('/pos')
  await page.getByRole('button', { name: 'Mở ca', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Mở ca làm việc' })
  await dialog.getByLabel('Tiền mặt đầu ca (đ)').fill('1000000')
  await dialog.getByRole('button', { name: 'Mở ca', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('region', { name: 'Chọn sản phẩm' }).getByRole('button', { name: SERUM }).click()
  await expect(page.getByRole('region', { name: 'Giỏ hàng' }).getByText(SERUM)).toBeVisible()
})

test('Tìm khách theo tên, dùng điểm, chọn voucher từ danh sách, chọn nhanh tiền khách đưa rồi F9', async ({ page }) => {
  await page.keyboard.press('F3')
  await page.keyboard.type('thùy dung')
  await expect(page.getByRole('option', { name: /Nguyễn Thị Thùy Dung/ })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Khách hàng' })).toContainText('0918234567')

  const pay = page.getByRole('region', { name: 'Thanh toán' })
  await pay.getByRole('button', { name: 'Tối đa' }).click()
  await expect(pay.getByLabel('Số điểm muốn dùng')).not.toHaveValue('')
  await expect(pay.getByRole('button', { name: 'Bỏ dùng' })).toBeVisible()

  await pay.getByRole('button', { name: 'Chọn voucher từ danh sách' }).click()
  await page.getByRole('dialog', { name: 'Chọn voucher' }).getByRole('button', { name: /GIAM100/ }).click()
  await expect(pay.getByRole('status')).toContainText('GIAM100')
  await expect(pay.getByRole('status')).not.toContainText('Đang kiểm tra')
  await pay.getByRole('button', { name: 'Bỏ mã GIAM100' }).click()
  await expect(pay.getByLabel('Mã voucher', { exact: true })).toHaveValue('')

  const complete = pay.getByRole('button', { name: /In hóa đơn và hoàn tất/ })
  await expect(complete).toBeDisabled()
  await pay.getByRole('button', { name: 'Vừa đủ' }).click()
  await expect(pay.getByText('Tiền thừa trả khách: 0 đ')).toBeVisible()
  await expect(complete).toBeEnabled()
  await page.keyboard.press('F9')
  await expect(page.getByRole('dialog', { name: 'Thanh toán thành công' })).toBeVisible()
})

test('Mã sai hiện lý do ngay tại mã; SĐT mới thì tạo khách và gắn vào đơn', async ({ page }) => {
  const pay = page.getByRole('region', { name: 'Thanh toán' })
  await pay.getByLabel('Mã voucher', { exact: true }).fill('khongco')
  await page.keyboard.press('Enter')
  await expect(pay.getByRole('status')).toContainText('không hợp lệ')

  await page.keyboard.press('F3')
  await page.keyboard.type('0977000111')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Tạo khách hàng nhanh' })
  await expect(dialog.getByLabel(/Số điện thoại/)).toHaveValue('0977000111')
  await expect(dialog.getByLabel(/Họ tên khách hàng/)).toBeFocused()
  await dialog.getByLabel(/Họ tên khách hàng/).fill('Khách Mới E2E')
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Khách hàng' })).toContainText('Khách Mới E2E')
})

test('Gõ số lượng vượt tồn thì giữ ở mức tối đa và cảnh báo; xóa giỏ phải xác nhận', async ({ page }) => {
  const cart = page.getByRole('region', { name: 'Giỏ hàng' })
  const quantity = cart.getByLabel(`Số lượng ${SERUM}`, { exact: true })
  await quantity.fill('2')
  await expect(cart.getByText('2 món')).toBeVisible()
  await quantity.fill('9999')
  await expect(quantity).not.toHaveValue('9999')
  await expect(cart.getByRole('alert')).toContainText('Không đủ hàng')

  await cart.getByRole('button', { name: 'Xóa giỏ' }).click()
  const dialog = page.getByRole('dialog', { name: 'Xóa giỏ hàng' })
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(cart.getByText(SERUM)).toBeVisible()
  await cart.getByRole('button', { name: 'Xóa giỏ' }).click()
  await dialog.getByRole('button', { name: 'Xóa giỏ' }).click()
  await expect(cart.getByText('0 món')).toBeVisible()
})

test('Tổng tiền và nút hoàn tất luôn nằm trọn trong màn hình 1366×768', async ({ page }) => {
  const rows = page.getByRole('region', { name: 'Chọn sản phẩm' }).locator('tbody button')
  for (let i = 1; i < 6; i++) {
    await rows.nth(i).click()
    await expect(page.getByRole('region', { name: 'Giỏ hàng' }).getByText(`${i + 1} món`)).toBeVisible()
  }
  await expect(page.getByRole('button', { name: /In hóa đơn và hoàn tất/ })).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Tổng tiền phải trả')).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
})
