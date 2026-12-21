/**
 * 布局与导航 E2E（FND-6 路由守卫 / FND-7 布局 / FND-8 多标签 / FND-14 移动端导航）
 *
 * 覆盖：多标签增删切、面包屑、未登录回跳、移动端 Drawer 导航。
 */
import { expect, test } from '@playwright/test';

test.describe('多标签页（FND-8）', () => {
  test('工作台无标签栏，进业务页出现固定首页+业务标签，关闭后隐藏', async ({ page }) => {
    await page.goto('/');
    // 工作台仅剩固定首页标签：整条标签栏不渲染，避免单独占一行
    await expect(page.locator('.ant-tabs-tab')).toHaveCount(0);

    // 通过首页「快捷入口」卡片 SPA 内导航到实体页（整页 goto 会重置内存标签状态）
    const quickEntry = page
      .locator('.cube-home-card')
      .filter({ hasText: '快捷入口' })
      .getByText('用户', { exact: true })
      .first();
    await expect(quickEntry).toBeVisible({ timeout: 10000 });
    await quickEntry.click();
    await expect(page.locator('.ant-tabs-tab')).toHaveCount(2, { timeout: 10000 });

    // 标签标题取菜单名而非"默认页面"（设计规范 §6.2：标签名与菜单关联）
    await expect(page.locator('.ant-tabs-tab', { hasText: '默认页面' })).toHaveCount(0);

    // 点击首页标签切换回工作台
    await page.locator('.ant-tabs-tab', { hasText: '首页' }).click();
    await expect(page.locator('.cube-home-card').first()).toBeVisible({ timeout: 8000 });

    // 关闭业务标签后仅剩固定首页，标签栏再次隐藏
    await page.locator('.ant-tabs-tab').nth(1).locator('.ant-tabs-tab-remove').click();
    await expect(page.locator('.ant-tabs-tab')).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator('.cube-home-card').first()).toBeVisible();
  });
});

test.describe('面包屑（FND-7）', () => {
  test('实体页显示当前菜单面包屑', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.cube-shell-header .ant-breadcrumb')).toContainText('用户', { timeout: 10000 });
  });
});

test.describe('布局切换（B-07）', () => {
  test('可在左右、顶部、混合布局间切换，刷新后保持', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.cube-shell-sider')).toBeVisible({ timeout: 10000 });

    const switcher = page.getByRole('button', { name: '切换布局' });
    await switcher.click();
    await page.getByRole('menuitem', { name: '顶部布局' }).click();
    await expect(page.locator('.cube-shell-top-menu')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.cube-shell-sider')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('.cube-shell-top-menu')).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: '切换布局' }).click();
    await page.getByRole('menuitem', { name: '混合布局' }).click();
    await expect(page.locator('.cube-shell-top-menu')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.cube-shell-sider')).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: '切换布局' }).click();
    await page.getByRole('menuitem', { name: '左右布局' }).click();
    await expect(page.locator('.cube-shell-top-menu')).toHaveCount(0);
    await expect(page.locator('.cube-shell-sider')).toBeVisible({ timeout: 8000 });
  });
});

test.describe('登录守卫回跳（FND-6）', () => {
  test('未登录访问受保护页 → 跳登录并携带回跳参数', async ({ browser }) => {
    // 显式清空登录态，避免继承 project 级 storageState
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('/Admin/User');
    await page.waitForURL(/\/login\?r=/, { timeout: 8000 });
    expect(page.url()).toContain(encodeURIComponent('/Admin/User'));
    await ctx.close();
  });
});

test.describe('侧栏菜单图标（B-02）', () => {
  test('叶子菜单图标按语义区分', async ({ page }) => {
    await page.goto('/');
    const menu = page.locator('.cube-shell-menu');
    await expect(menu).toBeVisible({ timeout: 15000 });
    await expect(menu.getByText('系统管理', { exact: true })).toBeVisible();

    // 子菜单默认折叠、不渲染叶子项：逐个展开一级菜单后再统计
    const titles = menu.locator(':scope > li.ant-menu-submenu > .ant-menu-submenu-title');
    for (let i = 0; i < (await titles.count()); i++) {
      await titles.nth(i).click();
    }

    const icons = await menu.locator('li.ant-menu-item').evaluateAll((items) =>
      items.map((el) => {
        const label = (el.querySelector('.ant-menu-title-content')?.textContent || '').trim();
        const cls = el.querySelector('.anticon')?.getAttribute('class') || '';
        return { label, name: /anticon-([a-z0-9-]+)/.exec(cls)?.[1] || '' };
      }),
    );

    expect(icons.length).toBeGreaterThanOrEqual(10);
    const missing = icons.filter((item) => !item.name).map((item) => item.label);
    expect(missing, `缺少图标的菜单：${missing.join('、')}`).toEqual([]);
    const distinct = new Set(icons.map((item) => item.name)).size;
    expect(distinct).toBeGreaterThanOrEqual(Math.ceil(icons.length / 2));
  });
});

test.describe('侧栏菜单层级（B-02）', () => {
  test('子菜单只在父菜单内展开，不在根级重复渲染', async ({ page }) => {
    await page.goto('/');
    const menu = page.locator('.cube-shell-menu');
    await expect(menu).toBeVisible({ timeout: 15000 });

    // 根级叶子菜单的文案若同时出现在子菜单里，说明扁平列表被当成一级菜单重复渲染
    const duplicated = await menu.evaluate((el) => {
      const roots = [...el.querySelectorAll(':scope > li.ant-menu-item .ant-menu-title-content')].map((n) =>
        (n.textContent || '').trim(),
      );
      const nested = new Set(
        [...el.querySelectorAll('li.ant-menu-submenu .ant-menu-title-content')].map((n) => (n.textContent || '').trim()),
      );
      return roots.filter((text) => text && nested.has(text));
    });
    expect(duplicated, `根级重复的子菜单：${duplicated.join('、')}`).toEqual([]);
  });
});

test.describe('移动端导航（FND-14）', () => {
  test('窄视口 Sider 隐藏，切换按钮打开 Drawer 导航', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto('/');
    // 先等 React 渲染出切换按钮再点击：Sider 隐藏断言在 React 未挂载时也会通过（元素不在 DOM 视为 hidden），
    // 若直接 evaluate 点击，按钮尚未存在 → 点击丢失 → Drawer 打不开（既有偶发 flaky 根因）
    await expect(page.locator('button[aria-label="切换导航"]')).toBeVisible({ timeout: 8000 });
    // <lg 时桌面 Sider 隐藏
    await expect(page.locator('.cube-shell-sider')).toBeHidden({ timeout: 8000 });
    // 顶栏切换按钮 → 移动 Drawer（7081 一体站点 antd 按钮可能被覆盖层遮挡，用原生 click 触发）
    // 注意：AntD5 Drawer 的 className 加在 content 元素上，.cube-mobile-drawer 即 .ant-drawer-content
    await page.evaluate(() => {
      (document.querySelector('button[aria-label="切换导航"]') as HTMLButtonElement | null)?.click();
    });
    await expect(page.locator('.cube-mobile-drawer')).toBeVisible({ timeout: 8000 });
    // Drawer 内渲染菜单
    await expect(page.locator('.cube-mobile-drawer').getByText('系统管理')).toBeVisible();
    await page.keyboard.press('Escape');
  });
});
