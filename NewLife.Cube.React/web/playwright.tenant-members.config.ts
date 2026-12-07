import { defineConfig, devices } from '@playwright/test';

/**
 * 租户列表成员入口隔离浏览器测试配置
 *
 * 只启动 Vite 前端预览，不启动后端；所有接口由 e2e/tenant-members.mock.spec.ts 用 page.route 拦截。
 * 运行前先构建到隔离目录：
 *   pnpm exec vite build --outDir ../../.tmp/tenant-members-web-dist --emptyOutDir
 * 再运行：
 *   pnpm exec playwright test --config playwright.tenant-members.config.ts
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /(tenant-members|special-pages)\.mock\.spec\.ts/,
  timeout: 30_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  webServer: {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 5183 --strictPort --outDir ../../.tmp/tenant-members-web-dist',
    url: 'http://localhost:5183',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  use: {
    baseURL: 'http://localhost:5183',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'zh-CN',
    ignoreHTTPSErrors: true,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
