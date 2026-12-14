// E2E trên backend thật: FE gọi API qua proxy /api tới http://localhost:3000.
// Cần backend đang chạy và container `beauty-shop-pg` có bản chụp seed (e2e/backend-reset.ts).
//   npx playwright test --config playwright.backend.config.ts
import base from './playwright.config'
import { defineConfig } from '@playwright/test'

process.env.E2E_BACKEND = '1'
const PORT = 5175

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_USE_MOCK: 'false', VITE_BACKEND_URL: process.env.BACKEND_URL || 'http://localhost:3000' },
  },
})
