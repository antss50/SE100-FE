/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backendTarget = env.VITE_BACKEND_URL || 'http://localhost:3000'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      watch: { ignored: ['**/test-results*/**', '**/playwright-report/**'] },
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test/setup.ts'],
      passWithNoTests: true,
      env: {
        VITE_USE_MOCK: 'true',
        VITE_MOCK_DELAY_MS: '0',
      },
    },
  }
})
