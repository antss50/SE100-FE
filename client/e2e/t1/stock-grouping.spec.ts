import { expect, test } from '@playwright/test'
import { login, resetApp } from '../helpers'

test('tồn kho: mọi lô của một sản phẩm nằm liền nhau trong cùng một trang (D54)', async ({ page }) => {
  await resetApp(page)
  await login(page, 'inventory01')
  await page.goto('/stock')
  const table = page.getByRole('table', { name: /Tồn kho theo lô/ })
  // Hai lô Bioderma có HSD cách xa nhau, trước đây bị tách sang hai trang.
  await expect(table.getByText('LOT-BIO-2301')).toBeVisible()
  await expect(table.getByText('LOT-BIO-2482')).toBeVisible()
  await expect(table.getByText('SKU-BIO-H2O500')).toHaveCount(1)
})
