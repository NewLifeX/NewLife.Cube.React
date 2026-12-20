import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E 配置（对齐 Vue 皮肤 web/e2e）
 *
 * 默认自启被测宿主（已构建产物）：先 `pnpm build` + `dotnet build UserCenter`。
 * 也可用环境变量 E2E_BASE_URL 指向其它站点（如 React 自托管一体化站点 7081）：
 *   $env:E2E_BASE_URL="http://localhost:7081"; pnpm test:e2e
 *
 * 多租户切换用例需要 EnableTenant=true，而开启后匿名注册必须携带租户信息（会影响普通注册流程），
 * 因此用独立的第二个宿主（5051，e2e/tenant-host.ps1 复制一份可丢弃的宿主与数据库副本）专门跑租户用例。
 */
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:5050';
/** 多租户专用宿主：与主宿主同一份数据库，只是本次进程开启了 EnableTenant */
const tenantBaseURL = process.env.E2E_TENANT_BASE_URL || 'http://localhost:5051';
/** 会话缓存文件：多套 E2E 并行（或使用不同账号）时用环境变量隔离，避免互相覆盖 */
const authFile = process.env.E2E_AUTH_FILE || '.auth/admin.json';
/** 多租户宿主的会话缓存（localStorage 按来源隔离，需单独登录一次） */
const tenantAuthFile = process.env.E2E_TENANT_AUTH_FILE || '.auth/tenant.json';
/** 会重新登录/登出、从而吊销共享令牌的用例（放到最后执行） */
const SESSION_SPECS = /(logout|close-account|role-permission-api)\.spec\.ts/;
/** 登录页含真实 admin 重登用例（含保存密码/SSO 回调）：必须排在会话套件之后，避免吊销 chromium 的共享令牌 */
const LOGIN_SPEC = /login\.spec\.ts/;
/** 多租户专用用例（含多租户宿主上的用户导航验证） */
const TENANT_SPECS = /(tenant|user-nav-tenant)\.spec\.ts/;
/** 独立 Vite 预览的 mock 用例：各有固定 ORIGIN 与专用 config，不在默认后端宿主上跑 */
const MOCK_SPECS = /(profile-tenants|special-pages|tenant-members)\.mock\.spec\.ts/;
/** 全链路手工冒烟（含真实登录与退出，必须最后执行，避免吊销共享令牌） */
const JOURNEY_SPEC = /journey\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  fullyParallel: false,
  // 限制并发 workers：7081 一体站点并发压力过大时 list.spec 等用例偶发时序失败（单独跑均通过）
  workers: 4,
  // 偶发失败重试 1 次：工作台 Dashboard 请求在服务端高负载时偶发网络失败（前端降级渲染，home/widget 卡断言语义变化），
  // 单独跑均通过，重试可显著降低全量跑抖动（配合 widget.spec 布局 afterEach 清理）
  retries: 1,
  reporter: [['list']],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'UserCenter.exe --urls http://localhost:5050',
          cwd: '../../Bin/UserCenter',
          url: 'http://localhost:5050/Auth/LoginConfig',
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command: 'powershell -NoProfile -ExecutionPolicy Bypass -File e2e/tenant-host.ps1',
          url: 'http://localhost:5051/Auth/LoginConfig',
          reuseExistingServer: true,
          timeout: 180_000,
        },
      ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',    // 固定浏览器语言：断言文案为中文，而 Playwright 测试上下文默认 en-US；
    // 语言链路（?lang= → 本地存储 → 浏览器 → 站点默认）会按浏览器语言选中文案。
    locale: 'zh-CN',    // 支持 https 自签证书站点（如 launchSettings 默认的 https://localhost:7116）
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: authFile },
      dependencies: ['setup'],
      // 多租户用例走独立宿主；重新登录/登出的用例放到最后的 session project；
      // 全链路冒烟含真实登录与退出，放到 session 之后的 journey project
      testIgnore: [SESSION_SPECS, LOGIN_SPEC, TENANT_SPECS, JOURNEY_SPEC, MOCK_SPECS],
    },
    {
      name: 'tenant-setup',
      testMatch: /tenant\.setup\.ts/,
      use: { baseURL: tenantBaseURL },
      dependencies: ['chromium'],
    },
    {
      name: 'tenant',
      testMatch: TENANT_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: tenantBaseURL, storageState: tenantAuthFile },
      dependencies: ['tenant-setup'],
    },
    {
      name: 'session',
      use: { ...devices['Desktop Chrome'], storageState: authFile },
      dependencies: ['tenant'],
      testMatch: SESSION_SPECS,
    },
    {
      // 登录页（真实重登）放在所有共享会话用例之后；使用干净上下文，不影响前面套件
      name: 'login',
      use: { ...devices['Desktop Chrome'], storageState: { cookies: [], origins: [] } },
      dependencies: ['session'],
      testMatch: LOGIN_SPEC,
    },
    {
      // 全链路手工冒烟：真实登录 admin/admin，走完产品主路径后退出登录。
      // 不继承 storageState，避免复用会话导致「登录」步骤失真；排在 session 之后执行，
      // 因此退出登录吊销的只是本用例自己的令牌，不影响其它用例。
      name: 'journey',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['login'],
      testMatch: JOURNEY_SPEC,
    },
  ],
});
