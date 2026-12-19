/**
 * 用户导航（UserNav）多租户宿主 E2E
 *
 * 在独立的多租户宿主（EnableTenant=true）上验证本人账户导航三项齐全：
 * 资料 → 账号安全 → 我的租户；激活态跟随、页面可用、刷新后仍是当前项。
 */
import { expect, test } from '@playwright/test';

test.describe('用户导航（多租户宿主）', () => {
  test('本人账户：资料 → 安全中心 → 我的租户，激活态正确且页面可用', async ({ page }) => {
    await page.goto('/profile');
    const nav = page.getByTestId('user-nav');
    await expect(nav).toBeVisible({ timeout: 15000 });
    await expect(nav).toHaveAttribute('data-user-nav-kind', 'account');
    await expect(nav.locator('[data-user-nav-key="tenants"]')).toBeVisible();
    await expect(nav.locator('[data-user-nav-key="profile"]')).toHaveAttribute('aria-current', 'page');

    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__userNavSpaMarker = 'alive';
    });
    await nav.locator('[data-user-nav-key="security"]').click();
    await expect(page).toHaveURL(/\/profile\/security$/);
    await expect(nav.locator('[data-user-nav-key="security"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('security-posture')).toBeVisible();

    await nav.locator('[data-user-nav-key="tenants"]').click();
    await expect(page).toHaveURL(/\/profile\/tenants$/);
    await expect(nav.locator('[data-user-nav-key="tenants"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name: '我的租户' })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('.ant-table, .ant-empty').first()).toBeVisible({ timeout: 15000 });
    expect(
      await page.evaluate(() => (window as unknown as Record<string, unknown>).__userNavSpaMarker),
      'UserNav 应使用 SPA 路由，不整页刷新',
    ).toBe('alive');

    await page.reload();
    const reloaded = page.getByTestId('user-nav');
    await expect(reloaded.locator('[data-user-nav-key="tenants"]')).toBeVisible({ timeout: 15000 });
    await expect(reloaded.locator('[data-user-nav-key="tenants"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name: '我的租户' })).toBeVisible();
  });
});
