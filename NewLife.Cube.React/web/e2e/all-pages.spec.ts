/**
 * 全站页面冒烟 E2E：逐个打开菜单中的全部页面，验证页面骨架渲染且无 JS 错误
 *
 * 背景：通用列表/表单由后端 meta 驱动，但每个实体页仍可能因控制器缺失、路由冲突、
 * 字段元数据异常而白屏或 404。本套件按菜单清单逐页冒烟，保证"所有页面可打开"。
 *
 * 列表页断言表表格渲染；配置页断言卡片渲染；同时禁止出现 404 结果页与控制台错误。
 *
 * 已知不在本环境验证的页面（保持注释，修复后移入 ROUTES）：
 * - /Cube/AppModule（应用插件）：Cube 6.17 已无 AppModuleController，菜单为历史数据
 * - /Cube/OrderManager（指令管理）：Cube 6.17 已无 OrderManagerController，菜单为历史数据
 * - /Admin/Index、/Admin/NotificationSend、/Admin/File：隐藏菜单，后端无对应 ConfigController
 * - /Admin/TenantUser：需要 tenantId，从租户页进入；无参数直达显示说明态而非实体列表
 */
import { expect, test } from '@playwright/test';

/** 页面类型：list=实体列表（表格），config=配置页（表单卡片），role=角色权限工作区 */
const ROUTES: Array<{ path: string; kind: 'list' | 'config' | 'role' }> = [
  // 魔方管理
  { path: '/Cube/AppLog', kind: 'list' },
  { path: '/Cube/PrincipalAgent', kind: 'list' },
  { path: '/Cube/Widget', kind: 'list' },
  { path: '/Cube/CronJob', kind: 'list' },
  { path: '/Cube/App', kind: 'list' },
  { path: '/Cube/Attachment', kind: 'list' },
  { path: '/Cube/Area', kind: 'list' },
  // 系统管理
  { path: '/Admin/AccessRule', kind: 'list' },
  { path: '/Admin/Core', kind: 'config' },
  { path: '/Admin/MailConfig', kind: 'list' },
  { path: '/Admin/NotificationRecord', kind: 'list' },
  { path: '/Admin/OAuthConfig', kind: 'list' },
  { path: '/Admin/OAuthLog', kind: 'list' },
  { path: '/Admin/SmsConfig', kind: 'list' },
  { path: '/Admin/Star', kind: 'config' },
  { path: '/Admin/Sys', kind: 'config' },
  { path: '/Admin/UserConnect', kind: 'list' },
  { path: '/Admin/UserOnline', kind: 'list' },
  { path: '/Admin/UserStat', kind: 'list' },
  { path: '/Admin/UserToken', kind: 'list' },
  { path: '/Admin/XCode', kind: 'config' },
  { path: '/Admin/Db', kind: 'list' },
  { path: '/Admin/Cube', kind: 'config' },
  { path: '/Admin/Parameter', kind: 'list' },
  { path: '/Admin/React', kind: 'config' },
  { path: '/Admin/Log', kind: 'list' },
  { path: '/Admin/Tenant', kind: 'list' },
  { path: '/Admin/Menu', kind: 'list' },
  { path: '/Admin/Role', kind: 'role' },
  { path: '/Admin/Department', kind: 'list' },
  { path: '/Admin/User', kind: 'list' },
  { path: '/Admin/Lov', kind: 'list' },
];

test.describe('全站页面冒烟（菜单全部页面）', () => {
  // 各页面互不共享账号级状态，允许同文件内并行
  test.describe.configure({ mode: 'parallel' });

  for (const { path, kind } of ROUTES) {
    test(`${path} 渲染正常且无 JS 错误`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });

      await page.goto(path);
      await expect(page.locator('.cube-shell-page-container')).toBeVisible({
        timeout: 15000,
      });

      if (kind === 'role') {
        // 新版角色工作区为自绘左右分栏（左角色列表、右权限矩阵），不再是通用实体表格
        await expect(page.locator('[data-testid^="role-item-"]').first()).toBeVisible({ timeout: 15000 });
        await expect(page.getByTestId('role-permission-matrix')).toBeVisible({ timeout: 15000 });
      } else if (kind === 'list') {
        await expect(page.locator('.ant-table')).toBeVisible({
          timeout: 15000,
        });
      } else {
        await expect(page.locator('.ant-card').first()).toBeVisible({
          timeout: 15000,
        });
      }

      // 不得落到 404 页面
      await expect(page.locator('.ant-result-404')).toHaveCount(0);
      await expect(page.getByText('抱歉，您访问的页面不存在')).toHaveCount(0);

      expect(
        errors.filter((e) => !e.includes('favicon')),
        `控制台/页面错误: ${errors.join('; ')}`,
      ).toEqual([]);
    });
  }
});
