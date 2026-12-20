/**
 * 用户导航（UserNav）E2E
 *
 * 覆盖：
 * 1. 本人账户：资料 → 安全中心，激活态跟随，密码强度即时提示，SPA 切换不整页刷新；
 * 2. 管理员查看用户：从详情进入六个用户上下文入口，目标 id 保持、列表加载、刷新可用；
 * 3. 旧式 /Admin/User/Detail?Id= 归一化并保留 ?tab= 深链；UserNav 与详情内 Tabs 分层；
 * 4. 非管理员（可靠 mock /Auth/Info）：不渲染 UserNav，也不请求目标用户摘要；
 * 5. 手机 390：轨道内横滚、页面无横滚、Tab / Enter 可操作；
 * 6. 目标摘要失败回退「用户 #id」，不阻断导航；
 * 7. 普通无关页面不显示。
 */
import { expect, test, type Page } from '@playwright/test';

const ROW = '.ant-table-tbody tr.ant-table-row';

/** 从用户列表首行头像进入详情页并返回用户主键 */
async function openFirstUserDetail(page: Page): Promise<string> {
  await page.goto('/Admin/User');
  await expect(page.locator(ROW).first()).toBeVisible({ timeout: 20000 });
  await page.locator('.cube-cell-activate').first().click();
  await expect(page).toHaveURL(/\/Admin\/User\/Detail\/\d+/);
  const match = /\/Admin\/User\/Detail\/(\d+)/.exec(page.url());
  expect(match, '详情地址应带用户编号').not.toBeNull();
  // 等详情页与 UserNav 摘要的初始请求都落地，后续用例再统计请求不会串到这一步
  await expect(page.locator('.cube-user-detail-title')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('user-nav').getByTestId('user-nav-target-name')).not.toHaveText(
    /^用户 #/,
    { timeout: 15000 },
  );
  return match![1];
}

test.describe('用户导航（UserNav）', () => {
  test('本人账户：资料 → 安全中心切换激活态，密码强度实时提示且不整页刷新', async ({ page }) => {
    await page.goto('/profile');
    const nav = page.getByTestId('user-nav');
    await expect(nav).toBeVisible({ timeout: 15000 });
    await expect(nav).toHaveAttribute('data-user-nav-kind', 'account');
    await expect(nav.locator('[data-user-nav-key="profile"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[data-user-nav-key="security"]')).toBeVisible();
    // 主宿主未开启多租户：本人导航只显示两项
    await expect(nav.locator('[data-user-nav-key="tenants"]')).toHaveCount(0);

    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__userNavSpaMarker = 'alive';
    });
    await nav.locator('[data-user-nav-key="security"]').click();
    await expect(page).toHaveURL(/\/profile\/security$/);
    await expect(nav.locator('[data-user-nav-key="security"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[data-user-nav-key="profile"]')).not.toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name: '安全中心' })).toBeVisible();
    await expect(page.getByTestId('security-posture')).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as Record<string, unknown>).__userNavSpaMarker),
      'UserNav 应使用 SPA 路由，不整页刷新',
    ).toBe('alive');

    const pwd = page.locator('input#newPassword');
    await pwd.fill('Abcdefgh1!');
    const strength = page.getByTestId('password-strength');
    await expect(strength).toHaveAttribute('data-level', '4');
    await expect(strength).toContainText('密码强度：很强');
    await pwd.fill('abc');
    await expect(strength).toHaveAttribute('data-level', '1');
    await pwd.fill('');
    await expect(strength).toHaveCount(0);

    await nav.locator('[data-user-nav-key="profile"]').click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(nav.locator('[data-user-nav-key="profile"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('基础信息').first()).toBeVisible({ timeout: 10000 });
  });

  test('管理员查看用户：切换六个入口保持目标 id，列表加载正常且刷新可用', async ({ page }) => {
    const id = await openFirstUserDetail(page);
    const nav = page.getByTestId('user-nav');
    await expect(nav).toHaveAttribute('data-user-nav-kind', 'user');
    await expect(nav).toHaveAttribute('data-target-id', id);
    await expect(nav.getByTestId('user-nav-target-name')).not.toHaveText('');
    await expect(nav.locator('[data-user-nav-key="basic"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[data-user-nav-key="tokens"]')).toHaveAttribute(
      'href',
      `/Admin/UserToken?userId=${id}`,
    );

    const steps: Array<{ key: string; path: string; api: string }> = [
      { key: 'binds', path: 'UserConnect', api: 'userconnect' },
      { key: 'tokens', path: 'UserToken', api: 'usertoken' },
      { key: 'oauth', path: 'OAuthLog', api: 'oauthlog' },
      { key: 'logs', path: 'Log', api: 'log' },
      { key: 'notices', path: 'NotificationRecord', api: 'notificationrecord' },
    ];

    for (const step of steps) {
      const responsePromise = page.waitForResponse((res) => {
        if (res.request().method() !== 'GET') return false;
        const url = new URL(res.url());
        return (
          url.pathname.toLowerCase() === `/api/admin/${step.api}`.toLowerCase() &&
          url.searchParams.get('userId') === id
        );
      }, { timeout: 20000 });

      await nav.locator(`[data-user-nav-key="${step.key}"]`).click();
      const response = await responsePromise;
      expect(response.status(), `GET /Admin/${step.path}?userId=${id}`).toBe(200);
      await expect(page).toHaveURL(
        new RegExp(
          `/Admin/${step.path}\\?userId=${id}${step.key === 'notices' ? '&channel=InApp' : ''}$`,
        ),
      );
      await expect(nav).toHaveAttribute('data-target-id', id);
      await expect(nav.locator(`[data-user-nav-key="${step.key}"]`)).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.locator('.ant-table').first()).toBeVisible({ timeout: 15000 });
    }

    // 刷新后目标 id 与激活态仍保持，列表继续加载
    await page.reload();
    await expect(page.getByTestId('user-nav')).toHaveAttribute('data-target-id', id);
    await expect(page.getByTestId('user-nav').locator('[data-user-nav-key="notices"]')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('.ant-table').first()).toBeVisible({ timeout: 15000 });

    // 从通知记录点回资料详情：使用皮肤现有 /Detail/:id 路由
    await page.getByTestId('user-nav').locator('[data-user-nav-key="basic"]').click();
    await expect(page).toHaveURL(new RegExp(`/Admin/User/Detail/${id}$`));
    await expect(page.getByTestId('user-nav').locator('[data-user-nav-key="basic"]')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('旧式 Detail?Id= 归一化并保留 tab；UserNav 激活项不受页内 Tabs 影响', async ({ page }) => {
    const id = await openFirstUserDetail(page);
    await page.goto(`/Admin/User/Detail?Id=${id}&tab=tokens`);

    await expect(page).toHaveURL(new RegExp(`/Admin/User/Detail/${id}\\?tab=tokens$`));
    await expect(page.getByRole('tab', { name: /令牌/ })).toHaveAttribute('aria-selected', 'true', {
      timeout: 15000,
    });
    const nav = page.getByTestId('user-nav');
    await expect(nav.locator('[data-user-nav-key="basic"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[data-user-nav-key="tokens"]')).not.toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[data-user-nav-key="basic"]')).toHaveAttribute('href', `/Admin/User/Detail/${id}`);
  });

  test('非管理员（mock /Auth/Info）：不显示目标导航，也不请求目标用户摘要', async ({ page }) => {
    const id = await openFirstUserDetail(page);

    let summaryRequests = 0;
    page.on('request', (request) => {
      if (new RegExp(`/api/Admin/User/${id}(?:\\?|$)`).test(request.url())) summaryRequests += 1;
    });
    await page.route('**/Auth/Info', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (json?.data && typeof json.data === 'object') json.data.isSystemAdmin = false;
      await route.fulfill({ response, json });
    });

    await page.goto(`/Admin/UserToken?userId=${id}`);
    await expect(page.locator('.ant-table').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
    expect(summaryRequests, '非管理员不应请求目标用户摘要').toBe(0);
  });

  test('手机 390：轨道内横滚且页面无横滚，Tab/Enter 可操作', async ({ page }) => {
    const id = await openFirstUserDetail(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const nav = page.getByTestId('user-nav');
    await expect(nav).toBeVisible();
    await expect(page.getByTestId('user-nav-rail')).toHaveAttribute('data-overflow-end', 'true', {
      timeout: 10000,
    });

    const before = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      win: window.innerWidth,
    }));
    expect(before.doc).toBeLessThanOrEqual(before.win);
    expect(before.body).toBeLessThanOrEqual(before.win);
    const sizes = await page.locator('[data-testid="user-nav-scroll"]').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(sizes.scrollWidth).toBeGreaterThan(sizes.clientWidth);

    await nav.locator('[data-user-nav-key="basic"]').focus();
    await page.keyboard.press('Tab');
    const binds = nav.locator('[data-user-nav-key="binds"]');
    await expect(binds).toBeFocused();
    const focus = await binds.evaluate((el) => {
      const style = getComputedStyle(el);
      return { focusVisible: el.matches(':focus-visible'), outline: style.outlineStyle, width: style.outlineWidth };
    });
    expect(focus.focusVisible).toBe(true);
    expect(focus.outline).not.toBe('none');
    expect(focus.width).not.toBe('0px');

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/Admin/UserConnect\\?userId=${id}$`));
    await expect(nav.locator('[data-user-nav-key="binds"]')).toHaveAttribute('aria-current', 'page');
    const after = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      win: window.innerWidth,
    }));
    expect(after.doc).toBeLessThanOrEqual(after.win);
  });

  test('目标摘要失败回退「用户 #id」，不阻断导航', async ({ page }) => {
    const id = await openFirstUserDetail(page);
    await page.route(`**/api/Admin/User/${id}`, (route) => route.abort());
    await page.goto(`/Admin/UserToken?userId=${id}`);

    const nav = page.getByTestId('user-nav');
    await expect(nav.locator('[data-testid="user-nav-target-name"]')).toHaveText(`用户 #${id}`);
    await expect(nav).toHaveAttribute('data-target-id', id);
    await expect(nav.locator('[data-user-nav-key="tokens"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('.cube-user-nav-meta')).toHaveCount(0);

    await nav.locator('[data-user-nav-key="logs"]').click();
    await expect(page).toHaveURL(new RegExp(`/Admin/Log\\?userId=${id}$`));
    await expect(page.getByTestId('user-nav').locator('[data-user-nav-key="logs"]')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('普通无关页面不显示 UserNav', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.cube-home-grid .cube-home-widget').first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByTestId('user-nav')).toHaveCount(0);

    await page.goto('/Admin/User');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
  });
});
