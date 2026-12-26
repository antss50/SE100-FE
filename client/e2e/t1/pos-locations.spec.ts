import { expect, test, type Page } from '@playwright/test'
import { login, resetApp } from '../helpers'

const sku = 'SKU-ROM-JLT06'

type Position = [onHandQty: number, warehouseQty: number]

async function setStock(page: Page, positions: Position[]) {
  const product = await page.evaluate(({ sku, positions }) => {
    const key = (name: string) => Object.keys(localStorage).find((entry) => entry.startsWith(`se100_mock_${name}_v`))!
    const products = JSON.parse(localStorage.getItem(key('products'))!) as { id: number; sku: string; productName: string; barcode: string | null }[]
    const batches = JSON.parse(localStorage.getItem(key('batches'))!) as { productId: number; onHandQty: number; warehouseQty: number; blockedQty: number }[]
    const product = products.find((entry) => entry.sku === sku)!
    const own = batches.filter((batch) => batch.productId === product.id)
    own.forEach((batch, index) => {
      batch.onHandQty = positions[index][0]
      batch.warehouseQty = positions[index][1]
      batch.blockedQty = 0
    })
    localStorage.setItem(key('batches'), JSON.stringify(batches))
    return product
  }, { sku, positions })
  await page.reload()
  return product
}

test.beforeEach(async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BACKEND), 'Test can thiệp trực tiếp dữ liệu mock trong localStorage')
  await resetApp(page)
  await login(page, 'cashier01')
  await page.evaluate(() => {
    const key = (name: string) => Object.keys(localStorage).find((entry) => entry.startsWith(`se100_mock_${name}_v`))!
    const users = JSON.parse(localStorage.getItem(key('users'))!) as { id: number; username: string; fullName: string }[]
    const cashier = users.find((user) => user.username === 'cashier01')!
    localStorage.setItem(key('shifts'), JSON.stringify([{
      shiftId: 1, shiftCode: 'CA-POS-TEST', cashierId: cashier.id, cashierName: cashier.fullName,
      openedAt: new Date().toISOString(), openingCash: 1_000_000, status: 'OPEN',
      closedAt: null, expectedCash: null, actualCash: null, differenceAmount: null,
      note: null, handoverConfirmedBy: null, handoverConfirmedByName: null,
    }]))
  })
  await page.goto('/pos')
})

test('POS có hàng trên kệ và trong kho: chọn kệ, giữ vị trí khi tăng, đổi FEFO khi gạt', async ({ page }) => {
  const product = await setStock(page, [[2, 2], [3, 1]])
  await page.getByPlaceholder(/Tìm theo tên, SKU, barcode/).fill(sku)
  const productTable = page.getByRole('region', { name: 'Chọn sản phẩm' })
  await expect(productTable.locator('th')).toHaveText(['Sản phẩm', 'Giá', 'Lô FEFO', 'Tồn', 'Trưng bày', 'HSD'])
  const row = productTable.locator('tr', { hasText: product.productName })
  await expect(row.locator('td').nth(3)).toHaveText('5')
  await expect(row.locator('td').nth(4)).toHaveText('2')
  await row.getByRole('button', { name: product.productName }).click()
  const cart = page.getByRole('region', { name: 'Giỏ hàng' })
  const toggle = cart.getByRole('switch', { name: `Lấy hàng trên kệ: ${product.productName}` })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(cart.getByText(/Lô LOT-ROM-2503/)).toBeVisible()
  await expect(cart.getByText(/Trong kho:.*Trưng bày:/)).toHaveCount(0)
  await cart.getByRole('button', { name: `Tăng số lượng ${product.productName}` }).click()
  await expect(cart.getByLabel(`Số lượng ${product.productName}`, { exact: true })).toHaveValue('2')
  await cart.getByRole('button', { name: `Tăng số lượng ${product.productName}` }).click()
  await expect(cart.getByLabel(`Số lượng ${product.productName}`, { exact: true })).toHaveValue('2')
  await expect(cart.getByRole('alert')).toContainText('Hãy chủ động đổi vị trí lấy hàng')
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(cart.getByText(/Lô LOT-ROM-2410/)).toBeVisible()
})

test('POS hết hàng trên kệ: quét SKU chọn kho và khóa chiều bật', async ({ page }) => {
  const product = await setStock(page, [[2, 2], [1, 1]])
  const table = page.getByRole('region', { name: 'Chọn sản phẩm' })
  await page.getByPlaceholder(/Tìm theo tên, SKU, barcode/).fill(sku)
  await expect(table.locator('tr', { hasText: product.productName }).locator('td').nth(4)).toHaveText('0')
  await page.getByPlaceholder('Quét mã vạch (F2)').fill(sku)
  await page.getByPlaceholder('Quét mã vạch (F2)').press('Enter')
  const toggle = page.getByRole('switch', { name: `Lấy hàng trên kệ: ${product.productName}` })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(toggle).toBeDisabled()
})

test('POS hết hàng trong kho: quét barcode chọn kệ và khóa chiều tắt', async ({ page }) => {
  const product = await setStock(page, [[2, 0], [1, 0]])
  await page.getByPlaceholder('Quét mã vạch (F2)').fill(product.barcode!)
  await page.getByPlaceholder('Quét mã vạch (F2)').press('Enter')
  const toggle = page.getByRole('switch', { name: `Lấy hàng trên kệ: ${product.productName}` })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(toggle).toBeDisabled()
})

test('POS hết hàng toàn bộ: không thêm sản phẩm', async ({ page }) => {
  const product = await setStock(page, [[0, 0], [0, 0]])
  await page.getByPlaceholder(/Tìm theo tên, SKU, barcode/).fill(sku)
  await expect(page.getByRole('region', { name: 'Chọn sản phẩm' }).getByRole('button', { name: product.productName })).toHaveCount(0)
  await page.getByPlaceholder('Quét mã vạch (F2)').fill(sku)
  await page.getByPlaceholder('Quét mã vạch (F2)').press('Enter')
  await expect(page.getByRole('region', { name: 'Giỏ hàng' }).getByText(product.productName)).toHaveCount(0)
})
