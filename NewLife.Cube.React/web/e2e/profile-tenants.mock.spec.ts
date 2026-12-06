/**
 * 我的租户（/profile/tenants）隔离浏览器用例
 *
 * 不启动后端、不访问数据库/外网：所有 /Auth、/Cube、/api 请求由 page.route 返回固定数据。
 * 覆盖：全部成员关系（含停用/不可切换）、仅 canSwitch 项可切换、切换后刷新、系统管理员返回后台、
 * 加载/空态/多租户关闭/失败重试。
 *
 * 运行：pnpm exec playwright test --config playwright.tenants.config.ts
 */
import { expect, test, type Page, type Route } from '@playwright/test';

interface TenantItem {
  tenantId: number;
  code: string;
  name: string;
  enable: boolean;
  tenantEnable: boolean;
  roleNames: string;
  joinTime: string;
  canSwitch: boolean;
}

interface MockState {
  enableTenant: boolean;
  isSystemAdmin: boolean;
  currentTenantId: number;
  items: TenantItem[];
  error: string | null;
  switchError: string | null;
  switchStatus: number;
  delayMs: number;
  tenantsRequests: number;
  switchCalls: Array<{ tenantId: number | null; body: string | null }>;
}

const ORIGIN = 'http://localhost:4173';

const BASE_ITEMS: TenantItem[] = [
  {
    tenantId: 1,
    code: 't1',
    name: '测试租户',
    enable: true,
    tenantEnable: true,
    roleNames: '管理员',
    joinTime: '2026-01-01T00:00:00',
    canSwitch: true,
  },
  {
    tenantId: 2,
    code: 't2',
    name: '可切换租户',
    enable: true,
    tenantEnable: true,
    roleNames: '成员',
    joinTime: '2026-02-01T00:00:00',
    canSwitch: true,
  },
  {
    tenantId: 3,
    code: 't3',
    name: '成员停用租户',
    enable: false,
    tenantEnable: true,
    roleNames: '访客',
    joinTime: '2026-03-01T00:00:00',
    canSwitch: false,
  },
  {
    tenantId: 4,
    code: 't4',
    name: '租户停用租户',
    enable: true,
    tenantEnable: false,
    roleNames: '访客',
    joinTime: '2026-04-01T00:00:00',
    canSwitch: false,
  },
];

function createState(overrides: Partial<MockState> = {}): MockState {
  return {
    enableTenant: true,
    isSystemAdmin: true,
    currentTenantId: 1,
    items: BASE_ITEMS,
    error: null,
    switchError: null,
    switchStatus: 400,
    delayMs: 0,
    tenantsRequests: 0,
    switchCalls: [],
    ...overrides,
  };
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/** 注册后端 mock：只拦截 XHR/Fetch，静态资源继续走 Vite */
async function mockBackend(page: Page, state: MockState) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!['xhr', 'fetch'].includes(request.resourceType())) return route.continue();

    const url = new URL(request.url());
    if (url.origin !== ORIGIN) return route.abort();

    const path = url.pathname;

    if (path === '/Auth/Tenants') {
      state.tenantsRequests += 1;
      if (state.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.delayMs));
      if (state.error) return json(route, { code: 500, message: state.error });

      return json(route, {
        code: 0,
        data: {
          enableTenant: state.enableTenant,
          currentTenantId: state.currentTenantId,
          tenantMode: state.currentTenantId === 0 ? 1 : 2,
          isSystemAdmin: state.isSystemAdmin,
          items: state.items.map((item) => ({
            ...item,
            // 对齐 TenantMembershipHelper：租户启用时，系统管理员即使成员停用也可切换
            canSwitch: item.tenantEnable && (state.isSystemAdmin || item.enable),
            isCurrent: item.tenantId === state.currentTenantId,
          })),
        },
      });
    }

    if (path === '/Auth/SwitchTenant') {
      // 后端 SwitchTenant(Int32 tenantId) 是 [ApiController] 简单参数，默认从查询字符串绑定。
      // 这里按真实绑定规则只读 query；缺少 tenantId 时模拟模型绑定失败。
      const raw = url.searchParams.get('tenantId');
      const body = request.postData();
      state.switchCalls.push({ tenantId: raw === null ? null : Number(raw), body });
      if (raw === null) {
        return json(route, { code: 400, message: 'tenantId is required' }, 400);
      }

      if (state.switchError) {
        return json(route, { code: state.switchStatus, message: state.switchError }, state.switchStatus);
      }

      state.currentTenantId = Number(raw);
      return json(route, { code: 0, data: true });
    }

    if (path === '/Auth/Info') {
      return json(route, {
        code: 0,
        data: {
          id: 1,
          name: 'tenant01',
          displayName: '测试用户',
          roleName: '系统管理员',
          enableTenant: state.enableTenant,
          tenantMode: state.currentTenantId === 0 ? 1 : 2,
          tenantId: state.currentTenantId,
          tenantName: '测试租户',
          isSystemAdmin: state.isSystemAdmin,
          tenants: state.items
            // 对齐 TenantMembershipHelper.GetSwitchable：只返回服务端允许切换的租户
            .filter((item) => item.tenantEnable && (state.isSystemAdmin || item.enable))
            .map((item) => ({ id: item.tenantId, code: item.code, name: item.name })),
        },
      });
    }

    if (path === '/Cube/MenuTree') return json(route, { code: 0, data: [] });
    if (path === '/Cube/Site') {
      return json(route, {
        code: 0,
        data: {
          name: '测试站点',
          logo: '',
          language: { current: 'zh-CN', default: 'zh-CN', options: [], locked: false },
          features: { menuSearch: false },
        },
      });
    }
    if (path === '/api/Admin/React/Languages') {
      return json(route, {
        data: { languages: [], current: 'zh-CN', default: 'zh-CN', forced: null },
      });
    }

    if (path.startsWith('/Notify/')) return json(route, { code: 0, data: [] });
    if (path.startsWith('/Auth/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/Cube/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/api/')) return json(route, { code: 0, data: null });

    return route.continue();
  });
}

/** 打开我的租户页：写入 mock token 后等待页面标题出现 */
async function openTenants(page: Page, state: MockState) {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'mock-token');
    localStorage.setItem('cube-language', 'zh-CN');
  });
  await mockBackend(page, state);
  await page.goto('/profile/tenants');
  await expect(page.getByRole('heading', { name: '我的租户' })).toBeVisible({ timeout: 15_000 });
}

/** 打开首页，等待顶栏用户菜单就绪 */
async function openHome(page: Page, state: MockState) {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'mock-token');
    localStorage.setItem('cube-language', 'zh-CN');
  });
  await mockBackend(page, state);
  await page.goto('/');
  await expect(page.locator('.cube-user-trigger')).toBeVisible({ timeout: 15_000 });
}

test('顶栏选择非零租户按 query tenantId 切换', async ({ page }) => {
  const state = createState();
  await openHome(page, state);

  await page.locator('.cube-user-trigger').click();
  await page.getByText('可切换租户', { exact: true }).click();

  await expect.poll(() => state.switchCalls.length).toBe(1);
  expect(state.switchCalls[0].tenantId).toBe(2);
  expect(state.switchCalls[0].body ?? '').not.toContain('tenantId');
});

test('顶栏管理员可切换成员停用但租户启用的租户', async ({ page }) => {
  const state = createState();
  await openHome(page, state);

  await page.locator('.cube-user-trigger').click();
  await page.getByText('成员停用租户', { exact: true }).click();

  await expect.poll(() => state.switchCalls.length).toBe(1);
  expect(state.switchCalls[0].tenantId).toBe(3);
  expect(state.switchCalls[0].body ?? '').not.toContain('tenantId');
});

test('普通用户顶栏不显示成员停用的不可切换租户', async ({ page }) => {
  const state = createState({ isSystemAdmin: false });
  await openHome(page, state);

  await page.locator('.cube-user-trigger').click();
  await expect(page.getByText('可切换租户', { exact: true })).toBeVisible();
  await expect(page.getByText('成员停用租户', { exact: true })).toHaveCount(0);
});

test('顶栏系统管理员返回管理后台按 query tenantId=0 切换', async ({ page }) => {
  const state = createState();
  await openHome(page, state);

  await page.locator('.cube-user-trigger').click();
  await page.getByText('系统管理后台', { exact: true }).click();

  await expect.poll(() => state.switchCalls.length).toBe(1);
  expect(state.switchCalls[0].tenantId).toBe(0);
  expect(state.switchCalls[0].body ?? '').not.toContain('tenantId');
});

test('展示全部租户，仅 canSwitch 项可切换，切换后刷新状态', async ({ page }) => {
  const state = createState();
  await openTenants(page, state);

  await expect(page.getByText('测试租户', { exact: true })).toBeVisible();
  await expect(page.getByText('可切换租户', { exact: true })).toBeVisible();
  await expect(page.getByText('成员停用租户', { exact: true })).toBeVisible();
  await expect(page.getByText('租户停用租户', { exact: true })).toBeVisible();
  await expect(page.getByText('成员已停用').first()).toBeVisible();
  await expect(page.getByText('租户已停用').first()).toBeVisible();

  const switchButtons = page.getByRole('button', { name: '切换租户' });
  // 系统管理员：可切换租户 + 成员停用但租户启用的租户都显示切换按钮
  await expect(switchButtons).toHaveCount(2);
  const disabledMemberRow = page.getByRole('row', { name: /成员停用租户/ });
  await expect(disabledMemberRow.getByRole('button', { name: '切换租户' })).toBeVisible();
  await page.getByRole('row', { name: /可切换租户/ }).getByRole('button', { name: '切换租户' }).click();

  await expect.poll(() => state.switchCalls.length).toBe(1);
  expect(state.switchCalls[0].tenantId).toBe(2);
  expect(state.switchCalls[0].body ?? '').not.toContain('tenantId');
  // 切换成功后整页刷新，重新拉取 /Auth/Tenants 并显示新的当前租户
  await expect(page.getByText('当前租户：可切换租户')).toBeVisible({ timeout: 15_000 });
});

test('普通用户不可切换成员停用但租户启用的关系', async ({ page }) => {
  const state = createState({ isSystemAdmin: false });
  await openTenants(page, state);

  const disabledMemberRow = page.getByRole('row', { name: /成员停用租户/ });
  await expect(disabledMemberRow.getByText('成员已停用').first()).toBeVisible();
  await expect(disabledMemberRow.getByRole('button', { name: '切换租户' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '切换租户' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '返回管理后台' })).toHaveCount(0);
});

test('系统管理员返回管理后台并刷新状态', async ({ page }) => {
  const state = createState();
  await openTenants(page, state);

  await page.getByRole('button', { name: '返回管理后台' }).click();

  await expect.poll(() => state.switchCalls.length).toBe(1);
  expect(state.switchCalls[0].tenantId).toBe(0);
  expect(state.switchCalls[0].body ?? '').not.toContain('tenantId');
  await expect(page.getByText('当前处于系统管理后台')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: '返回管理后台' })).toHaveCount(0);
});

test('加载中、空态与多租户关闭状态明确', async ({ page }) => {
  const loadingState = createState({ items: [], delayMs: 800 });
  await openTenants(page, loadingState);
  await expect(page.getByText('加载中')).toBeVisible();
  await expect(page.getByText('你还没有加入任何租户。')).toBeVisible({ timeout: 15_000 });

  const disabledState = createState({ enableTenant: false, items: [] });
  await page.unroute('**/*');
  await mockBackend(page, disabledState);
  await page.reload();
  await expect(page.getByText('当前系统未启用多租户')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('当前租户：系统管理后台')).toHaveCount(0);
});

test('切换 HTTP 400 只显示服务端业务 message', async ({ page }) => {
  const state = createState({ switchError: 'switch denied', switchStatus: 400 });
  await openTenants(page, state);

  await page.getByRole('button', { name: '切换租户' }).first().click();

  await expect(page.locator('.ant-message-notice')).toHaveCount(1);
  await expect(page.locator('.ant-message-notice')).toContainText('switch denied');
  await expect(page.locator('.ant-message-notice')).not.toContainText('Request failed with status code 400');
  await expect(page.getByText('当前租户：测试租户')).toBeVisible();
});

test('顶栏切换 HTTP 400 只显示服务端业务 message', async ({ page }) => {
  const state = createState({ switchError: 'top bar denied', switchStatus: 400 });
  await openHome(page, state);

  await page.locator('.cube-user-trigger').click();
  await page.getByText('可切换租户', { exact: true }).click();

  await expect(page.locator('.ant-message-notice')).toHaveCount(1);
  await expect(page.locator('.ant-message-notice')).toContainText('top bar denied');
  await expect(page.locator('.ant-message-notice')).not.toContainText('Request failed with status code 400');
});

test('加载失败展示错误并可重试', async ({ page }) => {
  const state = createState({ error: 'mock failure' });
  await openTenants(page, state);

  await expect(page.getByText('加载租户失败')).toBeVisible();
  await expect(page.locator('.ant-alert-description').filter({ hasText: 'mock failure' })).toBeVisible();
  // 页面自己展示错误状态，拦截器不应再弹一次 toast
  await expect(page.locator('.ant-message-notice')).toHaveCount(0);

  state.error = null;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('测试租户', { exact: true })).toBeVisible({ timeout: 15_000 });
});
