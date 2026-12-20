/**
 * 列表表单打开方式（对齐最新 Vue）：默认右侧抽屉，设置中心可切换并保存为居中弹窗。
 */
import { expect, test } from '@playwright/test';

const ROW = '.ant-table-tbody tr.ant-table-row';

test.describe('列表表单打开方式', () => {
  test('无偏好时新增用户默认打开右侧抽屉；可在设置中心切换为居中弹窗并刷新保持', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: 15000 });
    await page.evaluate(() => localStorage.removeItem('cube-form-surface'));
    await page.reload();
    await page.waitForSelector(ROW, { timeout: 15000 });

    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await expect(page.locator('.ant-drawer:visible')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.ant-modal:visible')).toHaveCount(0);
    await page.locator('.ant-drawer:visible .ant-drawer-close').click();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0, { timeout: 8000 });

    await page.goto('/Admin/Cube');
    const pref = page.getByTestId('form-surface-preference');
    await expect(pref).toBeVisible({ timeout: 15000 });
    await expect(pref.getByRole('radio', { name: /右侧抽屉/ })).toHaveAttribute('aria-checked', 'true');
    await pref.getByRole('radio', { name: /居中弹窗/ }).click();
    await page.getByRole('button', { name: '保存设置' }).click();
    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('cube-form-surface')), { timeout: 15000 })
      .toBe('modal');
    // 保存后页面会重载应用设置
    await page.waitForLoadState('load');
    await page.waitForTimeout(800);

    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: 15000 });
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await expect(page.locator('.ant-modal:visible')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
    await page.locator('.ant-modal:visible .ant-modal-close').click();
  });
});
