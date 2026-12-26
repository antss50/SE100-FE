// D53: không bảng nào được tràn khung hay sinh thanh cuộn ngang ở các độ rộng desktop.
import { expect, test, type Page } from '@playwright/test'
import { login, resetApp } from '../helpers'

const WIDTHS = [1366, 1280, 1024]
const SCREENS: Record<string, string[]> = {
  admin: ['/products', '/customers', '/customers/KH0001', '/users', '/suppliers', '/suppliers/1', '/purchase-orders', '/purchase-orders/new', '/purchase-orders/1', '/promotions', '/audit-logs', '/reports'],
  manager01: ['/stock', '/inventory-checks', '/inventory-checks/new', '/shifts', '/shifts/1', '/orders', '/returns'],
  inventory01: ['/stock/10', '/transfers', '/transfers/1', '/inventory-checks/1', '/inventory-checks/2', '/disposals', '/disposals/new', '/disposals/2'],
  cashier01: ['/orders/8', '/returns/1', '/products'],
}

/** Bảng rộng hơn khung cuộn gần nhất, hoặc cả trang rộng hơn cửa sổ. */
function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = []
    for (const table of document.querySelectorAll('table')) {
      let box = table.parentElement
      while (box && getComputedStyle(box).overflowX === 'visible') box = box.parentElement
      const extra = box ? box.scrollWidth - box.clientWidth : 0
      if (extra > 0) found.push(`${table.caption?.textContent ?? table.tHead?.textContent ?? 'bảng'}: +${extra}px`)
    }
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth) found.push(`trang: +${root.scrollWidth - root.clientWidth}px`)
    return found
  })
}

async function expectNoOverflow(page: Page, label: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 768 })
    await expect.poll(() => overflowing(page), { message: `${label} ở ${width}px` }).toEqual([])
  }
}

for (const [user, paths] of Object.entries(SCREENS)) {
  test(`bảng không cuộn ngang với ${user}`, async ({ page }) => {
    test.setTimeout(90_000)
    await resetApp(page)
    await login(page, user)
    for (const path of paths) {
      await page.goto(path)
      await expect(page.locator('main table').first()).toBeVisible()
      await expect(page.locator('main table tbody tr').first()).toBeVisible()
      await expectNoOverflow(page, path)
      const tabs = page.getByRole('tab')
      for (let i = 1; i < (await tabs.count()); i++) {
        await tabs.nth(i).click()
        await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true')
        await expect(page.getByText('Đang tải', { exact: false })).toHaveCount(0)
        await expectNoOverflow(page, `${path} tab ${i + 1}`)
      }
    }
  })
}

test('bảng sản phẩm POS không cuộn ngang', async ({ page }) => {
  await resetApp(page)
  await login(page, 'cashier01')
  await page.goto('/pos')
  await page.getByRole('button', { name: 'Mở ca', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Mở ca làm việc' })
  await dialog.getByLabel('Tiền mặt đầu ca (đ)').fill('1000000')
  await dialog.getByRole('button', { name: 'Mở ca', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('tr[data-pos-product-id]').first()).toBeVisible()
  await expectNoOverflow(page, '/pos')
})
