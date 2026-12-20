/**
 * 多租户宿主登录会话（global setup）
 *
 * 多租户用例跑在独立的第二个宿主（默认 5051，进程内临时开启 EnableTenant），
 * 与主宿主来源不同，localStorage 不通用，因此单独登录一次并保存 storageState。
 *
 * 指向外部站点（E2E_BASE_URL）且未显式给 E2E_TENANT_BASE_URL 时跳过：外部环境是否开启多租户未知，
 * tenant.spec 会按 LoginConfig.enableTenant 自行判定跳过。
 */
import { test as setup, expect } from '@playwright/test';

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin';

setup('登录多租户宿主并保存会话', async ({ page }) => {
  setup.skip(
    !!process.env.E2E_BASE_URL && !process.env.E2E_TENANT_BASE_URL,
    '外部站点未提供多租户宿主地址，跳过租户会话初始化',
  );

  await page.goto('/login');
  await page.getByPlaceholder('用户名 / 邮箱 / 手机号').fill(ADMIN_USER);
  await page.getByPlaceholder('请输入密码').fill(ADMIN_PASS);
  await page.getByRole('button', { name: '登 录' }).click();
  await page.waitForURL('**/');
  await expect(page.locator('.cube-home-grid').first()).toBeVisible({ timeout: 15000 });

  await page.evaluate(() => localStorage.setItem('cube-form-surface', 'modal'));
  await page.context().storageState({ path: process.env.E2E_TENANT_AUTH_FILE || '.auth/tenant.json' });
});
