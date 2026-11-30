/// <reference types="vitest/config" />
// Chạy bộ test luồng API (src/mocks/*-flows.test.ts, mock-contract.test.ts) trên backend thật.
// Cần: backend chạy ở http://localhost:3000 và container Postgres `beauty-shop-pg` có bản chụp seed
// (xem e2e/backend-reset.ts).   npx vitest run --config vitest.backend.config.ts
import path from 'node:path'
import { defineConfig } from 'vitest/config'

const reset = path.resolve(import.meta.dirname, 'e2e/backend-reset.ts')

export default defineConfig({
  plugins: [
    {
      name: 'mocks-index-to-backend-reset',
      enforce: 'pre',
      resolveId(source, importer) {
        if (!importer) return null
        const target = path.resolve(path.dirname(importer), source)
        if (target === path.resolve(import.meta.dirname, 'src/mocks/index') || target === path.resolve(import.meta.dirname, 'src/mocks')) return reset
        return null
      },
    },
  ],
  test: {
    environment: 'jsdom',
    include: ['src/mocks/*-flows.test.ts', 'src/mocks/mock-contract.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: {
      VITE_USE_MOCK: 'false',
      VITE_API_BASE_URL: process.env.BACKEND_API_URL || 'http://localhost:3000/api/v1',
    },
  },
})
