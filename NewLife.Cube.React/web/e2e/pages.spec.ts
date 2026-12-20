/**
 * 页面级 E2E（AUTH-6 /unauthorized + HOME-2 /loading）
 *
 * 覆盖：未授权页加载无错误、加载页加载无错误。
 */
import { expect, test } from '@playwright/test';

test.describe('未授权页（/unauthorized）', () => {
  test('默认展示 401 登录失效提示与重新登录入口', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/unauthorized');
    await expect(page.getByText('401').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('登录已失效').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /重新登录/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /返回首页/ })).toBeVisible();
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('?status=403 展示无权限说明、所需权限与返回工作台，不显示登录按钮', async ({ page }) => {
    await page.goto('/unauthorized?status=403&permission=Admin.User.Update');
    await expect(page.getByText('403').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('你没有访问这个页面的权限').first()).toBeVisible();
    await expect(page.getByText('Admin.User.Update')).toBeVisible();
    await expect(page.getByRole('button', { name: /返回工作台/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /重新登录/ })).toHaveCount(0);
  });
});

test.describe('加载页（/loading）', () => {
  test('页面加载无错误且展示加载指示器', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/loading');
    // antd Spin 加载指示器
    await expect(page.locator('.ant-spin-spinning').first()).toBeVisible({ timeout: 10000 });
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });
});
