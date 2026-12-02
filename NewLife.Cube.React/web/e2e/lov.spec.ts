/**
 * 值集管理页 E2E（/Admin/Lov）
 *
 * 覆盖：新增枚举型手工值集 → 维护枚举明细并保存 → 搜索定位 → 删除清理。
 * 数据隔离：使用唯一编码（Enum.E2E_Lov_{时间戳}），结束后经 API 兜底清理。
 */
import { expect, test } from '@playwright/test';

const API = '/api/Admin/Lov';
const SUFFIX = `E2E_Lov_${Date.now()}`;
const CODE = `Enum.${SUFFIX}`;

/** 读取登录令牌（storageState 只带 localStorage，直接用 request 需显式带头） */
async function authHeaders(page: import('@playwright/test').Page): Promise<Record<string, string>> {
  const token = await page.evaluate(() => localStorage.getItem('token'));
  return token ? { Authorization: `Bearer ${token}` } : {};
}

test.describe('值集管理（/Admin/Lov）', () => {
  test('新增枚举值集、维护枚举明细、搜索与删除', async ({ page, request }) => {
    try {
      await page.goto('/Admin/Lov');
      await expect(page.locator('.ant-card')).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('button', { name: /新\s*增/ })).toBeVisible();

      // 新增定义
      await page.getByRole('button', { name: /新\s*增/ }).click();
      const editModal = page.locator('.ant-modal').filter({ hasText: '值集编码' });
      await expect(editModal).toBeVisible({ timeout: 10000 });
      await editModal.getByLabel('值集编码').fill(SUFFIX);
      await editModal.getByLabel('名称').fill('E2E 值集');
      await editModal.getByRole('button', { name: /OK|确 定/ }).click();
      await expect(editModal).toBeHidden({ timeout: 10000 });

      // 列表出现新定义
      const row = page.locator('tr.ant-table-row', { hasText: CODE });
      await expect(row).toBeVisible({ timeout: 10000 });

      // 维护枚举明细
      await row.getByRole('button', { name: '枚举值' }).click();
      const configModal = page.locator('.ant-modal').filter({ hasText: '值集配置' });
      await expect(configModal).toBeVisible({ timeout: 10000 });
      await configModal.getByRole('button', { name: /新\s*增/ }).click();
      await configModal.getByLabel('值').fill('1');
      await configModal.getByLabel('显示文本').fill('待处理');
      await configModal.getByRole('button', { name: /新\s*增/ }).click();
      await configModal.getByLabel('值').nth(1).fill('2');
      await configModal.getByLabel('显示文本').nth(1).fill('已完成');
      await configModal.getByRole('button', { name: '保存配置' }).click();
      await expect(configModal).toBeHidden({ timeout: 10000 });
      await expect(page.locator('.ant-message').getByText('配置已保存')).toBeVisible({ timeout: 10000 });

      // API 回读明细
      const headers = await authHeaders(page);
      const config = await request.get(`${API}/GetConfig?id=${encodeURIComponent(CODE)}`, { headers });
      expect(config.ok()).toBeTruthy();
      const configBody = await config.json();
      expect(configBody.data.enumItems).toEqual([
        expect.objectContaining({ value: '1', label: '待处理' }),
        expect.objectContaining({ value: '2', label: '已完成' }),
      ]);

      // 搜索定位
      await page.getByPlaceholder(/值集编码/).fill(CODE);
      await page.getByPlaceholder(/值集编码/).press('Enter');
      const searched = page.locator('tr.ant-table-row', { hasText: CODE });
      await expect(searched).toBeVisible({ timeout: 10000 });
      await expect(page.locator('tr.ant-table-row')).toHaveCount(1);

      // 页面删除并确认
      await searched.getByRole('button', { name: /删\s*除/ }).click();
      await page
        .locator('.ant-popover')
        .getByRole('button', { name: /确\s*定|OK/ })
        .click();
      await expect(page.locator('.ant-message').getByText('删除成功')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('tr.ant-table-row', { hasText: CODE })).toHaveCount(0);
    } finally {
      // 兜底清理（失败路径也能回收测试数据）
      const headers = await authHeaders(page);
      await request.delete(`${API}/${encodeURIComponent(CODE)}`, { headers }).catch(() => undefined);
    }
  });

  test('列表为空时不崩溃且展示空状态', async ({ page, request }) => {
    // 用一个不存在的关键字过滤，验证空状态与页面稳定（不改动数据）
    await page.goto('/Admin/Lov');
    await expect(page.locator('.ant-card')).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder(/值集编码/).fill(`no-such-${Date.now()}`);
    await page.getByPlaceholder(/值集编码/).press('Enter');
    await expect(page.locator('.ant-empty-description').getByText('暂无数据')).toBeVisible({ timeout: 10000 });
    expect(request).toBeTruthy();
  });
});
