/**
 * 租户列表「成员」虚拟入口列隔离浏览器用例
 *
 * 不启动后端、不访问数据库/外网：/Auth、/Cube、/api 请求全部由 page.route 返回固定数据。
 * 覆盖：虚拟 Members 列缺行值时按元数据 displayName 渲染链接、URL 占位符无行值时保持 '-'、
 * 点击成员入口真实导航到 /Admin/TenantUser?tenantId={Id}，且 tenantId 继续透传给列表查询。
 *
 * 运行：
 *   pnpm exec vite build --outDir ../../.tmp/tenant-members-web-dist --emptyOutDir
 *   pnpm exec playwright test --config playwright.tenant-members.config.ts
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const ORIGIN = `http://localhost:${process.env.E2E_MOCK_PORT || '5183'}`;

interface MockState {
  tenantListRequests: string[];
  tenantUserListRequests: string[];
}

const TENANT_ROWS = [
  { Id: 7, Name: '租户甲', ManagerName: '张三' },
  { Id: 8, Name: '租户乙', ManagerName: '李四' },
];

const TENANT_META = {
  entity: { name: 'Tenant', displayName: 'Tenant', primaryKey: 'Id' },
  setting: { enableAdd: false, enableSelect: false, enableTableDoubleClick: false },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'Name', typeName: 'String', displayName: '名称' },
    { name: 'ManagerName', typeName: 'String', displayName: '管理员' },
    // 对齐 TenantController：AddListField("Members") + DisplayName + Url + Target
    {
      name: 'Members',
      typeName: 'String',
      displayName: 'Member',
      url: '/Admin/TenantUser?tenantId={Id}',
      target: '_self',
      virtual: true,
    },
    // 对照：模板占位符取不到行值时不应生成死链
    {
      name: 'Trace',
      typeName: 'String',
      displayName: 'Trace',
      url: '/Admin/Log?traceId={TraceId}',
      virtual: true,
    },
  ],
  search: [],
  addForm: [],
  editForm: [],
  detail: [],
};

const TENANT_USER_META = {
  entity: { name: 'TenantUser', displayName: 'TenantUser', primaryKey: 'Id' },
  setting: { enableAdd: false, enableSelect: false, enableTableDoubleClick: false },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'UserName', typeName: 'String', displayName: 'User' },
  ],
  search: [],
  addForm: [],
  editForm: [],
  detail: [],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/** 注册最小后端 mock：只拦截 XHR/Fetch，静态资源继续走 Vite preview */
async function mockBackend(page: Page, state: MockState) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!['xhr', 'fetch'].includes(request.resourceType())) return route.continue();

    const url = new URL(request.url());
    if (url.origin !== ORIGIN) return route.abort();

    const path = url.pathname;

    if (path === '/api/Admin/Tenant/meta') return json(route, { code: 0, data: TENANT_META });
    if (path === '/api/Admin/Tenant') {
      state.tenantListRequests.push(url.search);
      return json(route, {
        code: 0,
        data: TENANT_ROWS,
        page: { pageIndex: 1, pageSize: 20, totalCount: TENANT_ROWS.length },
      });
    }

    if (path === '/api/Admin/TenantUser/meta') return json(route, { code: 0, data: TENANT_USER_META });
    if (path === '/api/Admin/TenantUser') {
      state.tenantUserListRequests.push(url.search);
      return json(route, {
        code: 0,
        data: [{ Id: 11, UserName: '成员甲' }],
        page: { pageIndex: 1, pageSize: 20, totalCount: 1 },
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
      return json(route, { data: { languages: [], current: 'zh-CN', default: 'zh-CN', forced: null } });
    }

    if (path === '/Auth/Info') {
      return json(route, {
        code: 0,
        data: {
          id: 1,
          name: 'tenant01',
          displayName: '测试用户',
          roleName: '系统管理员',
          enableTenant: true,
          isSystemAdmin: true,
          tenants: [],
        },
      });
    }

    if (path.startsWith('/Notify/')) return json(route, { code: 0, data: [] });
    if (path.startsWith('/Auth/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/Cube/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/api/')) return json(route, { code: 0, data: null });

    return route.continue();
  });
}

async function openTenantList(page: Page, state: MockState) {
  // addInitScript 必须早于任何导航注册（经 page.route 内部导航不受影响）
  await page.goto('/__blank__').catch(() => undefined);
  await page.evaluate(() => {
    localStorage.setItem('token', 'mock-token');
    localStorage.setItem('cube-language', 'zh-CN');
  });
  await mockBackend(page, state);
  await page.goto('/Admin/Tenant', { waitUntil: 'networkidle' });
  await expect(page.getByText('租户甲', { exact: true })).toBeVisible({ timeout: 15_000 });
}

test('虚拟 Members 列缺行值仍渲染链接，点击导航并透传 tenantId', async ({ page }) => {
  const state: MockState = { tenantListRequests: [], tenantUserListRequests: [] };
  await openTenantList(page, state);

  // 行里没有 Members 原始值，链接文字取元数据 displayName；行 Id 替换进 URL
  const member = page.getByRole('link', { name: 'Member' }).first();
  await expect(member).toHaveAttribute('href', '/Admin/TenantUser?tenantId=7');
  await expect(member).toHaveAttribute('target', '_self');

  // 对照：Trace 模板占位符缺行值，维持 '-'，不是链接
  await expect(page.getByRole('link', { name: 'Trace' })).toHaveCount(0);

  await member.click();

  // 真实导航（整页）到成员页，URL 参数保留
  await expect(page).toHaveURL(/\/Admin\/TenantUser\?tenantId=7$/);
  await expect(page.getByText('成员甲', { exact: true })).toBeVisible({ timeout: 15_000 });
  // 成员页列表查询必须继续携带 tenantId（EntityListPage 读取地址栏 query 后透传）
  await expect.poll(() => state.tenantUserListRequests.length).toBeGreaterThan(0);
  expect(state.tenantUserListRequests.some((search) => new URLSearchParams(search).get('tenantId') === '7')).toBe(true);
});
