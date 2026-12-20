/**
 * 系统管理特殊页隔离浏览器用例（K-03/K-05/K-06/H-07）
 *
 * 不启动后端、不访问数据库/外网：/Auth、/Cube、/api 请求全部由 page.route 返回固定数据。
 * 覆盖本批次补齐的缺口：
 * - K-03 租户成员管理：直接从租户页进入成员页，列表按 tenantId 查询，展示角色与关键操作；
 * - K-05 服务器信息：基本信息 + 程序集/进程模块/服务器变量分区，令牌类请求头脱敏；
 * - K-06 数据库管理：连接列表 → 结构视图（数据表 / 实体模型 / 模型差异）；
 * - H-07 特殊页降级：无 `canDevelop`（meta 无列表字段或缺失）时给出说明页而不是白屏。
 *
 * 运行：
 *   pnpm exec vite build --outDir ../../.tmp/special-pages-web-dist --emptyOutDir
 *   pnpm exec playwright test --config playwright.tenant-members.config.ts e2e/special-pages.mock.spec.ts
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const ORIGIN = `http://localhost:${process.env.E2E_MOCK_PORT || '5183'}`;

interface MockState {
  tenantUserListRequests: string[];
}

const TENANT_MEMBER_ROWS = [
  { Id: 11, UserId: 3, UserName: '成员甲', RoleIds: '1,2', RoleNames: '管理员,审计', Enable: true, CreateTime: '2026-01-02 03:04:05' },
];

const TENANT_USER_META = {
  entity: { name: 'TenantUser', displayName: 'TenantUser', primaryKey: 'Id' },
  setting: { enableAdd: false, enableSelect: false, enableTableDoubleClick: false },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'UserName', typeName: 'String', displayName: 'User' },
  ],
  search: [],
  addForm: [],
  editForm: [
    { name: 'UserId', typeName: 'Int32', displayName: '用户' },
    { name: 'RoleIds', typeName: 'String', displayName: '角色', dataSource: { 1: '管理员', 2: '审计' } },
    { name: 'RoleId', typeName: 'Int32', displayName: '主角色', dataSource: { 1: '管理员', 2: '审计' } },
  ],
  detail: [],
};

const SERVER_INFO = {
  system: '/Admin/Index/Main',
  path: 'C:\\Apps\\UserCenter',
  host: 'localhost:5050',
  local: '127.0.0.1:5050',
  remote: '127.0.0.1:5555',
  application: 'UserCenter',
  version: '.NET 10.0',
  os: 'Windows',
  osVersion: '11',
  cpu: '16 cores',
  openTime: '00:01:02:03',
  serverTime: '2026-12-07 23:00:00',
  memory: 'Physical: 8G/16G',
  processTime: '5s since start',
  gc: 'IsServerGC=False',
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

/** 注册最小后端 mock：只拦截 XHR/Fetch，静态资源继续走 Vite preview */
async function mockBackend(page: Page, state: MockState) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!['xhr', 'fetch'].includes(request.resourceType())) return route.continue();

    const url = new URL(request.url());
    if (url.origin !== ORIGIN) return route.abort();
    const path = url.pathname;

    // K-03 租户成员
    if (path === '/api/Admin/TenantUser/meta') return json(route, { code: 0, data: TENANT_USER_META });
    if (path === '/api/Admin/TenantUser') {
      state.tenantUserListRequests.push(url.search);
      return json(route, {
        code: 0,
        data: TENANT_MEMBER_ROWS,
        pager: { pageIndex: 1, pageSize: 20, totalCount: TENANT_MEMBER_ROWS.length },
      });
    }

    // K-05 服务器信息
    if (path === '/api/Admin/Index/Main') return json(route, { code: 0, data: SERVER_INFO });
    if (path === '/api/Admin/Index/ServerVarList')
      return json(route, {
        code: 0,
        data: {
          server: [
            { name: 'Authorization', value: 'Bearer abcdefghijklmn' },
            { name: 'Host', value: 'localhost:5050' },
          ],
          requestName: 'Microsoft.AspNetCore.Http.DefaultHttpRequest',
          request: [{ name: 'Method', value: 'GET' }],
        },
      });
    if (path === '/api/Admin/Index/AssemblyList')
      return json(route, { code: 0, data: [{ name: 'UserCenter', title: '用户中心', fileVersion: '1.0.0.0', compileTime: '2026-12-07', location: 'C:\\app\\UserCenter.dll' }] });
    if (path === '/api/Admin/Index/ProcessList')
      return json(route, { code: 0, data: [{ name: 'UserCenter.exe', companyName: '新生命', description: '用户中心', version: '1.0.0.0', fileName: 'C:\\app\\UserCenter.exe' }] });
    if (path === '/api/Admin/Index/Dashboard') return json(route, { code: 0, data: { widgets: [] } });

    // K-06 数据库
    if (path === '/api/Admin/Db')
      return json(route, {
        code: 0,
        data: [{ name: 'Membership', type: 'Sqlite', version: '3.0', connStr: 'Data Source=Membership.db;Password=secret12', entities: 12, tables: 12, backups: 1 }],
      });
    if (path === '/api/Admin/Db/tables')
      return json(route, { code: 0, data: [{ name: 'User', tableName: 'User', displayName: '用户', count: 3, columns: [{ name: 'Id', columnName: 'Id', type: 'Int32', primaryKey: true, identity: true }] }] });
    if (path === '/api/Admin/Db/entities') return json(route, { code: 0, data: [] });
    if (path === '/api/Admin/Db/diff')
      return json(route, { code: 0, data: [{ name: 'User', tableName: 'User', hasEntityModel: true, extraColumns: ['Legacy'], xmlFragment: '<Column Name="Legacy"/>' }] });

    // H-07：无元数据的控制器
    if (path === '/api/Admin/Index') return json(route, { code: 404, message: 'Not found' }, 404);

    if (path === '/Cube/MenuTree') return json(route, { code: 0, data: [] });
    if (path === '/Cube/Site')
      return json(route, {
        code: 0,
        data: {
          name: '测试站点',
          logo: '',
          language: { current: 'zh-CN', default: 'zh-CN', options: [], locked: false },
          features: { menuSearch: false },
        },
      });
    if (path === '/api/Admin/React/Languages') return json(route, { data: { languages: [], current: 'zh-CN', default: 'zh-CN', forced: null } });

    if (path === '/Auth/Info') {
      return json(route, {
        code: 0,
        data: { id: 1, name: 'admin', displayName: '系统管理员', roleName: '系统管理员', enableTenant: true, isSystemAdmin: true, tenants: [] },
      });
    }

    if (path.startsWith('/Notify/')) return json(route, { code: 0, data: [] });
    if (path.startsWith('/Auth/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/Cube/')) return json(route, { code: 0, data: null });
    if (path.startsWith('/api/')) return json(route, { code: 0, data: null });

    return route.continue();
  });
}

async function open(page: Page, state: MockState, path: string) {
  // 先打开同源空页，再写入令牌与语言并注册接口 mock：直接 addInitScript 在本套 mock 配置下
  // 不会作用于首次导航，导致守卫把请求重定向到登录页、页面停留在全屏 Spin。
  await page.goto('/__blank__').catch(() => undefined);
  await page.evaluate(() => {
    localStorage.setItem('token', 'mock-token');
    localStorage.setItem('cube-language', 'zh-CN');
  });
  // 关键：page.route 中 abort 非本站请求会把 Chromium 的 error 事件派发到页面，
  // React 根节点据 window error 事件会挂起渲染，表现为整屏 Spin
  await mockBackend(page, state);
  await page.goto(path, { waitUntil: 'networkidle' });
}

test('K-03 租户成员页按 tenantId 查询并展示角色与关键操作', async ({ page }) => {
  const state: MockState = { tenantUserListRequests: [] };
  await open(page, state, '/Admin/TenantUser?tenantId=7');

  await expect(page.getByText('租户编号：7')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('成员甲', { exact: true })).toBeVisible();
  await expect(page.getByText('管理员', { exact: true })).toBeVisible();
  await expect(page.getByText('审计', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /添加成员/ })).toBeVisible();

  await expect.poll(() => state.tenantUserListRequests.length).toBeGreaterThan(0);
  expect(state.tenantUserListRequests.every((s) => new URLSearchParams(s).get('tenantId') === '7')).toBe(true);
});

test('K-05 服务器信息展示基本信息、程序集/进程/变量分区并脱敏令牌', async ({ page }) => {
  const state: MockState = { tenantUserListRequests: [] };
  await open(page, state, '/Admin/Index/Main');

  await expect(page.getByText('UserCenter', { exact: false }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('仅用户模块')).toBeVisible();

  await page.getByRole('tab', { name: /程序集/ }).click();
  await expect(page.getByText('用户中心', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: /进程模块/ }).click();
  await expect(page.getByText('UserCenter.exe', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: /服务器变量/ }).click();
  // 授权头脱敏：不出现完整令牌
  await expect(page.getByText('Bear***klmn')).toBeVisible();
  await expect(page.getByText('Bearer abcdefghijklmn')).toHaveCount(0);
});

test('K-06 数据库结构视图展示数据表与模型差异，连接串密码脱敏', async ({ page }) => {
  const state: MockState = { tenantUserListRequests: [] };
  await open(page, state, '/Admin/Db');

  await expect(page.getByText('Membership', { exact: true })).toBeVisible({ timeout: 15_000 });
  // 连接串整体按敏感键脱敏（首尾四位保留），不出现明文密码
  await expect(page.getByText('Data***et12', { exact: true })).toBeVisible();
  await expect(page.getByText(/secret12/)).toHaveCount(0);

  await page.getByRole('button', { name: /结\s*构/ }).first().click();
  await expect(page.getByRole('tab', { name: /数据表 \(1\)/ })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('tab', { name: /模型差异/ }).click();
  await expect(page.getByText('Legacy', { exact: true })).toBeVisible();
});

test('H-07 无元数据控制器展示说明页而不是白屏', async ({ page }) => {
  const state: MockState = { tenantUserListRequests: [] };
  // 清空登录重定向地址：说明页用例要求保持登录态，直接访问目标地址
  await page.goto('/__blank__').catch(() => undefined);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('token', 'mock-token');
    localStorage.setItem('cube-language', 'zh-CN');
  });
  await mockBackend(page, state);
  await page.goto('/Admin/Index');

  await expect(page.getByText('无法识别的页面')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /返回首页/ })).toBeVisible();
});
