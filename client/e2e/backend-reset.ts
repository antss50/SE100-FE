// Thay cho `mocks/index` khi chạy bộ test luồng API trên backend thật (vitest.backend.config.ts):
// `resetMockDb()` nạp lại dữ liệu seed của backend từ bản chụp trong container Postgres.
//
// Chuẩn bị (một lần, sau `npm run db:seed -- --reset` ở beauty_shop_be):
//   docker exec beauty-shop-pg pg_dump -U postgres -d beauty_shop_dev --data-only --disable-triggers -f /tmp/seed.sql
import { execFileSync } from 'node:child_process'

const CONTAINER = process.env.BACKEND_PG_CONTAINER || 'beauty-shop-pg'
const DB = process.env.BACKEND_PG_DB || 'beauty_shop_dev'

export function resetMockDb(): void {
  const sql = `DO $$ DECLARE t text; BEGIN
    SELECT string_agg(format('%I', tablename), ', ') INTO t FROM pg_tables WHERE schemaname = 'public';
    EXECUTE 'TRUNCATE ' || t || ' RESTART IDENTITY CASCADE';
  END $$;`
  execFileSync('docker', ['exec', CONTAINER, 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', DB, '-c', sql], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  })
  execFileSync('docker', ['exec', CONTAINER, 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', DB, '-f', '/tmp/seed.sql'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  })
}

export function installMockGlobals(): void {}

export function handleMockRequest(): never {
  throw new Error('Đang chạy test trên backend thật, không có mock adapter')
}
