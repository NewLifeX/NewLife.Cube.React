/**
 * 用户页图表弹窗布局回归
 *
 * 覆盖：桌面双列时画布撑满面板；三张图时末图通栏；窄屏自动改单列且不横向溢出。
 */
import { expect, test, type Page } from '@playwright/test';

const TABLE_TIMEOUT = 15000;
const ROW = '.ant-table-tbody tr.ant-table-row';
const CHART_MODAL = '.ant-modal:visible:has(.cube-chart-dialog-grid)';

async function openChartGroup(page: Page, label: string) {
  await page.goto('/Admin/User');
  await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
  await page.locator('.cube-toolbar button').filter({ hasText: label }).click();
  const modal = page.locator(CHART_MODAL);
  await modal.locator('canvas').first().waitFor({ state: 'visible', timeout: TABLE_TIMEOUT });
  return modal;
}

async function measureChartDialog(modal: ReturnType<Page['locator']>) {
  return modal.evaluate((root) => {
    const grid = root.querySelector<HTMLElement>('.cube-chart-dialog-grid')!;
    const modalBox = root.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    const panels = [...root.querySelectorAll<HTMLElement>('.cube-chart-dialog-panel')].map(
      (panel) => {
        const panelBox = panel.getBoundingClientRect();
        const canvasBox = panel.querySelector('canvas')!.getBoundingClientRect();
        return {
          left: panelBox.left,
          top: panelBox.top,
          width: panelBox.width,
          canvasWidth: canvasBox.width,
          canvasHeight: canvasBox.height,
        };
      },
    );
    return {
      modalWidth: modalBox.width,
      gridWidth: gridBox.width,
      gridScrollWidth: grid.scrollWidth,
      panels,
    };
  });
}

test.describe('用户页图表弹窗布局', () => {
  test('桌面双列图表撑满面板，不再挤成窄条', async ({ page }) => {
    const modal = await openChartGroup(page, '结构分布');
    await expect(modal.locator('canvas')).toHaveCount(2);
    // 等弹窗缩放动画结束再量尺寸，动画中的 transform 会按比例缩小 bounding box。
    await expect.poll(async () => (await measureChartDialog(modal)).modalWidth).toBe(1200);

    const layout = await measureChartDialog(modal);
    expect(layout.modalWidth).toBe(1200);
    expect(layout.panels).toHaveLength(2);
    expect(Math.abs(layout.panels[0].top - layout.panels[1].top)).toBeLessThan(2);
    for (const panel of layout.panels) {
      expect(panel.width).toBeGreaterThan(500);
      expect(panel.canvasWidth).toBeGreaterThan(panel.width * 0.92);
      expect(panel.canvasHeight).toBe(340);
    }
    expect(layout.gridScrollWidth).toBeLessThanOrEqual(layout.gridWidth + 1);
  });

  test('三张图时末图通栏，缩窄后自动改单列并保持画布填充', async ({ page }) => {
    const modal = await openChartGroup(page, '增长与活跃');
    await expect(modal.locator('canvas')).toHaveCount(3);
    await expect.poll(async () => (await measureChartDialog(modal)).modalWidth).toBe(1200);

    const wide = await measureChartDialog(modal);
    expect(Math.abs(wide.panels[0].top - wide.panels[1].top)).toBeLessThan(2);
    expect(wide.panels[2].top).toBeGreaterThan(wide.panels[0].top);
    expect(wide.panels[2].width).toBeGreaterThan(wide.panels[0].width * 1.9);

    await page.setViewportSize({ width: 820, height: 900 });
    await expect
      .poll(async () => {
        const current = await measureChartDialog(modal);
        return current.modalWidth > 780 &&
          Math.abs(current.panels[0].top - current.panels[1].top) > 2 &&
          current.panels.every((panel) => panel.canvasWidth > panel.width * 0.92);
      })
      .toBe(true);

    const narrow = await measureChartDialog(modal);
    expect(new Set(narrow.panels.map((panel) => Math.round(panel.top))).size).toBe(3);
    for (const panel of narrow.panels) {
      expect(panel.canvasWidth).toBeGreaterThan(panel.width * 0.92);
      expect(panel.canvasHeight).toBe(340);
    }
    expect(narrow.gridScrollWidth).toBeLessThanOrEqual(narrow.gridWidth + 1);
  });
});
