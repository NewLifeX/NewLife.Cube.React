/**
 * 用户统计页图表弹窗 E2E（UserStat + OnGetCharts / GET {type}/charts）
 *
 * 覆盖：列表加载；图表按钮按 meta 声明出现；点击后弹窗渲染多个 ECharts；
 * 关闭弹窗后表格仍在，无控制台错误。
 *
 * 注意：/Admin/UserStat 是隐藏菜单实体页（[Menu(0,false)]），直接访问路径。
 */
import { expect, test } from '@playwright/test';

const TABLE_TIMEOUT = 15000;
const ROW = '.ant-table-tbody tr.ant-table-row';
const CHART_BUTTON = '.cube-toolbar button:has(.anticon-line-chart)';
const CHART_MODAL = '.ant-modal:visible:has(.cube-chart-dialog-grid)';

test.describe('用户统计图表（/Admin/UserStat）', () => {
  test('列表页加载无错误且展示数据', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Admin/UserStat');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: TABLE_TIMEOUT });
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('有图表数据时显示图表按钮，点击弹窗渲染多张 ECharts 且保留表格', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Admin/UserStat');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const chartButton = page.locator(CHART_BUTTON).first();
    await expect(chartButton).toBeVisible({ timeout: TABLE_TIMEOUT });
    await chartButton.click();

    const modal = page.locator(CHART_MODAL);
    await expect(modal).toBeVisible({ timeout: TABLE_TIMEOUT });
    await expect(modal.locator('canvas').first()).toBeVisible({ timeout: TABLE_TIMEOUT });
    expect(await modal.locator('canvas').count()).toBeGreaterThanOrEqual(3);
    // 图表在弹窗内展示，不再挤走原表格
    await expect(page.locator(ROW).first()).toBeVisible();
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('关闭图表弹窗后表格照常显示且可再次打开', async ({ page }) => {
    await page.goto('/Admin/UserStat');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const chartButton = page.locator(CHART_BUTTON).first();
    await expect(chartButton).toBeVisible({ timeout: TABLE_TIMEOUT });

    await chartButton.click();
    await expect(page.locator(CHART_MODAL)).toBeVisible({ timeout: TABLE_TIMEOUT });
    await expect(page.locator(CHART_MODAL).locator('canvas').first()).toBeVisible({ timeout: TABLE_TIMEOUT });
    await page.locator(CHART_MODAL).locator('.ant-modal-close').click();
    await expect(page.locator(CHART_MODAL)).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: TABLE_TIMEOUT });

    await chartButton.click();
    await expect(page.locator(CHART_MODAL).locator('canvas').first()).toBeVisible({ timeout: TABLE_TIMEOUT });
  });
});
