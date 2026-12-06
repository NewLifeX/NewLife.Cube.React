import { defineConfig, devices } from '@playwright/test';

/**
 * 「我的租户」隔离浏览器测试配置
 *
 * 只启动 Vite 前端预览，不启动后端；所有接口由 e2e/profile-tenants.mock.spec.ts 用 page.route 拦截。
 * 运行前先构建到隔离目录：
 *   pnpm exec vite build --outDir ../../.tmp/spa12-web-dist --emptyOutDir
 * 再运行：
 *   pnpm exec playwright test --config playwright.tenants.config.ts
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /profile-tenants\.mock\.spec\.ts/,
  timeout: 30_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  webServer: {
    command: 'pnpm exec vite preview --port 4173 --strictPort --outDir ../../.tmp/spa12-web-dist',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'zh-CN',
    ignoreHTTPSErrors: true,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
