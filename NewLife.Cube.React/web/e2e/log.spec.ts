/**
 * 审计日志页 E2E（性能追踪 TraceId → 星尘调用链，以及日志详情阅读体验）
 *
 * 后端 LogController 的 TraceId 在请求期填入本地化文字（中文「追踪」/英文 Trace）、
 * StarWeb/trace?id={TraceId} 与 target=_blank；空 TraceId 行不生成链接。
 */
import { expect, test } from '@playwright/test';

const ROW = '.ant-table-tbody tr.ant-table-row';
const TABLE_TIMEOUT = 15000;
const TRACE_LINK = `${ROW} a[href*="trace?id="]`;

test.describe('审计日志页（/Admin/Log）', () => {
  test('列表页加载无错误且展示数据', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Admin/Log');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: TABLE_TIMEOUT });
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('性能追踪列：表头保留性能追踪，TraceId 行显示「追踪」并新窗口打开星尘调用链', async ({ page }) => {
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });

    await expect(page.locator('th', { hasText: /^(性能追踪|Trace)$/ }).first()).toBeVisible();

    const traceLinks = page.locator(TRACE_LINK);
    await expect(traceLinks.first()).toBeVisible({ timeout: 8000 });
    await expect(traceLinks.first()).toHaveText('追踪');
    await expect(traceLinks.first()).toHaveAttribute('target', '_blank');
    const href = await traceLinks.first().getAttribute('href');
    expect(href).toMatch(/^https?:\/\/.+\/trace\?id=[0-9a-f]+$/i);

    // 空 TraceId 行绝不能渲染 id= 为空的半截星尘链接
    const badHrefs = await traceLinks.evaluateAll((links) =>
      links
        .map((link) => (link as HTMLAnchorElement).href)
        .filter((url) => {
          try {
            return !new URL(url).searchParams.get('id');
          } catch {
            return true;
          }
        }),
    );
    expect(badHrefs).toEqual([]);
  });

  test('英文界面：列表链接文字随后端元数据翻译为 Trace', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cube-language', 'en-US'));
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });

    const traceLinks = page.locator(TRACE_LINK);
    await expect(traceLinks.first()).toBeVisible({ timeout: 8000 });
    await expect(traceLinks.first()).toHaveText('Trace');
  });

  test('审计日志主体放宽到全宽，详细信息获得更多空间且无页面级横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });

    const container = page.locator('.cube-shell-page-container');
    await expect(container).toHaveClass(/cube-shell-page-container--wide/);
    const box = await container.evaluate((el) => ({
      width: el.getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
    expect(box.width).toBeGreaterThan(1440);
    expect(box.overflow).toBeLessThanOrEqual(0);
  });

  test('日志详情：结论/正文/调用链/附近日志形成完整阅读路径', async ({ page }) => {
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const row = page.locator(ROW).filter({ has: page.locator('a[href*="trace?id="]') }).first();
    const href = await row.locator('a[href*="trace?id="]').getAttribute('href');
    expect(href).toBeTruthy();

    await row.getByRole('button', { name: '查看' }).click();
    const modal = page.locator('.ant-modal:visible').last();
    await expect(modal.locator('.cube-audit-detail')).toBeVisible({ timeout: 10000 });
    await expect(modal.locator('.cube-audit-detail-hero')).toBeVisible();
    await expect(modal.locator('.cube-audit-detail-body')).toBeVisible();
    await expect(modal.locator('.cube-audit-detail-article')).toBeVisible();

    const detailTrace = modal.locator('.cube-audit-detail-trace-link');
    await expect(detailTrace).toBeVisible();
    await expect(detailTrace).toHaveAttribute('href', href!);
    await expect(detailTrace).toHaveAttribute('target', '_blank');
    await expect(modal.locator('.cube-audit-detail-trace-id code')).toHaveText(/\w+/);
    await expect(modal.locator('.cube-audit-detail-nearby')).toHaveAttribute('href', /act=near&id=\d+&range=10/);

    await modal.locator('.ant-modal-close').click();
    await expect(modal).toHaveCount(0, { timeout: 8000 });
  });
});
