import { defineConfig } from 'vitest/config';

const TEST_DB =
  process.env['TEST_DATABASE_URL'] ??
  'postgresql://kanimasave:kanimasave_dev_password@localhost:5434/kanimasave_test?schema=public';
// globalSetup no recibe `test.env`: se fija también en el proceso principal.
process.env['DATABASE_URL'] = TEST_DB;

/** Integración de API contra PostgreSQL real (base `kanimasave_test` aislada) y MinIO de desarrollo. */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/*.e2e-spec.ts'],
    exclude: ['**/node_modules/**', 'dist/**'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      DATABASE_URL: TEST_DB,
      DISABLE_SCHEDULER: 'true',
      KANIMASAVE_NO_LISTEN: 'true',
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:4210',
      AUTH_RATE_LIMIT: '1000',
    },
  },
});
