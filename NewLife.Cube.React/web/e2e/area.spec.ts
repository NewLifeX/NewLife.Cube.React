/**
 * 地区管理页 E2E（/Cube/Area）：列表 | 地图 双模式
 *
 * 覆盖：页面加载列表正常、切换地图模式后 ECharts 中国地图渲染（canvas 出现）、无控制台错误；
 * 搜索用省/市/县地区选择与层级筛选（不再有父级数字区间），分页实体不启用树与上移/下移。
 */
import { expect, test } from './utils/accountLock';

const ROW = '.ant-table-tbody tr.ant-table-row';

test.describe('地区管理页（/Cube/Area 列表|地图双模式）', () => {
  test('页面加载显示列表与模式切换', async ({ page }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    // 模式切换 Segmented（列表 / 地图）
    await expect(page.getByText('列表', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('地图', { exact: true }).first()).toBeVisible();

    // 列表表头含经度/纬度
    await expect(page.locator('th', { hasText: '经度' })).toBeVisible();
  });

  test('切换地图模式渲染中国地图散点且无控制台错误', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    // 切换到地图模式
    await page.getByText('地图', { exact: true }).first().click();

    // ECharts 画布出现（data-testid="area-map" 内 canvas）
    const canvas = page.locator('[data-testid="area-map"] canvas').first();
    await expect(canvas).toBeVisible({ timeout: 15000 });

    // 地图模式有数据时出现 tooltip 相关实例；至少画布已渲染、无脚本错误
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('地区搜索改为三级地区与层级下拉；分页实体无树展开和上移下移', async ({ page }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    const panel = page.locator('.cube-search-panel');
    // 旧的「父级」数字区间已移除
    await expect(panel.locator('.cube-search-item', { hasText: '父级' })).toHaveCount(0);
    await expect(panel.getByPlaceholder('最小值')).toHaveCount(0);
    await expect(panel.getByPlaceholder('最大值')).toHaveCount(0);

    // 上级地区：省/市/县三级选择器（级联或 Tabs 方案），不是数字输入
    const region = panel.locator('.cube-search-item', { hasText: '上级地区' });
    await expect(region).toHaveCount(1);
    await expect(region.locator('.ant-select, input[readonly]').first()).toBeVisible();
    await expect(region.locator('.ant-input-number')).toHaveCount(0);

    // 层级下拉（省份/城市/区县/乡镇街道）
    const level = panel.locator('.cube-search-item', { hasText: '层级' });
    await expect(level).toHaveCount(1);
    await expect(level.locator('.ant-select')).toBeVisible();

    // 更新时间、拼音/简拼/地址编码搜索框已收口；补上覆盖这些维度的关键字框
    await expect(panel.locator('.cube-search-item', { hasText: '更新时间' })).toHaveCount(0);
    await expect(panel.locator('.cube-search-item', { hasText: '拼音' })).toHaveCount(0);
    await expect(panel.getByPlaceholder('请输入关键字')).toBeVisible();

    // 分页实体不按 ParentId 拼树：没有展开图标，也没有树节点才有的上移/下移
    await expect(page.locator('.ant-table-row-expand-icon')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /上\s*移/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /下\s*移/ })).toHaveCount(0);

    // 层级=省份，只返回省级行政区（34 条）
    await level.locator('.ant-select').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '省份' }).first().click();
    await page.keyboard.press('Escape');
    const [listReq] = await Promise.all([
      page.waitForRequest(
        (r) =>
          r.url().includes('/api/Cube/Area?') && r.method() === 'GET' && /[?&]Level=1(&|$)/i.test(r.url()),
        { timeout: 15000 },
      ),
      page.getByRole('button', { name: /搜\s*索/ }).click(),
    ]);
    expect(listReq.url()).toMatch(/[?&]Level=1/i);
    await expect(page.getByText(/共\s*34\s*条/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator(ROW).first()).toBeVisible();
  });

  test('上级地区三级选择器可以只选省级就按该省筛选', async ({ page }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    const region = page.locator('.cube-search-item', { hasText: '上级地区' });
    if (await region.locator('.ant-cascader').count()) {
      await region.locator('.ant-cascader').click();
      const province = page
        .locator('.ant-cascader-dropdown:visible .ant-cascader-menu')
        .first()
        .locator('.ant-cascader-menu-item')
        .filter({ hasText: '北京' })
        .first();
      await expect(province).toBeVisible({ timeout: 15000 });
      await province.click();
    } else {
      await region.locator('input[readonly]').first().click();
      const province = page
        .locator(
          '.ant-popover:visible [data-testid="area-tabs-item"], .ant-drawer:visible [data-testid="area-tabs-item"]',
        )
        .filter({ hasText: '北京' })
        .first();
      await expect(province).toBeVisible({ timeout: 15000 });
      await province.click();
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-cascader-dropdown:visible, .ant-popover:visible, .ant-drawer:visible')).toHaveCount(
      0,
      { timeout: 5000 },
    );

    const [listReq] = await Promise.all([
      page.waitForRequest(
        (r) =>
          r.url().includes('/api/Cube/Area?') && r.method() === 'GET' && /[?&]ParentId=110000(&|$)/i.test(r.url()),
        { timeout: 15000 },
      ),
      page.getByRole('button', { name: /搜\s*索/ }).click(),
    ]);
    expect(listReq.url()).toMatch(/[?&]ParentId=110000/i);
    await expect(page.getByText(/共\s*1\s*条/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator(ROW).first()).toContainText('110100');
  });

  test('关键字框统一检索名称与编码', async ({ page }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    await page.getByPlaceholder('请输入关键字').fill('110000');
    const [listReq] = await Promise.all([
      page.waitForRequest(
        (r) =>
          r.url().includes('/api/Cube/Area?') && r.method() === 'GET' && /[?&]Q=110000(&|$)/i.test(r.url()),
        { timeout: 15000 },
      ),
      page.getByRole('button', { name: /搜\s*索/ }).click(),
    ]);
    expect(listReq.url()).toMatch(/[?&]Q=110000/i);
    await expect(page.getByText(/共\s*1\s*条/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator(ROW).first()).toContainText('110000');
    await expect(page.locator(ROW).first()).toContainText('北京');
  });

  test('点击下级在当前页回填上级地区并过滤，不新开标签页', async ({ page, context }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    // 先筛出省份，第一行即「北京」（110000）
    const level = page.locator('.cube-search-item', { hasText: '层级' });
    await level.locator('.ant-select').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '省份' }).first().click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /搜\s*索/ }).click();
    await expect(page.getByText(/共\s*34\s*条/).first()).toBeVisible({ timeout: 15000 });

    const pagesBefore = context.pages().length;
    const row = page.locator(ROW).filter({ hasText: '北京' }).first();
    const [listReq] = await Promise.all([
      page.waitForRequest(
        (r) =>
          r.url().includes('/api/Cube/Area?') && r.method() === 'GET' && /[?&]ParentId=110000(&|$)/i.test(r.url()),
        { timeout: 15000 },
      ),
      row.getByRole('link', { name: '下级' }).click(),
    ]);
    expect(listReq.url()).toMatch(/[?&]ParentId=110000/i);
    await page.waitForTimeout(300);
    expect(context.pages().length).toBe(pagesBefore);
    await expect(page).toHaveURL(/\/Cube\/Area$/);
    await expect(page.getByText(/共\s*1\s*条/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator(ROW).first()).toContainText('110100');

    // 上级地区已回填到搜索区，并且可编辑（不是 URL 固定范围的只读态）
    const region = page.locator('.cube-search-item', { hasText: '上级地区' });
    await expect(region).toContainText('北京');
    await expect(region.locator('.ant-select-disabled')).toHaveCount(0);

    // 重置后可回到完整列表
    await page.getByRole('button', { name: /重\s*置/ }).click();
    await expect(page.getByText(/共\s*46[,]?558\s*条/).first()).toBeVisible({ timeout: 15000 });
  });

  test('地区分类与地区分布地图跟随当前查询条件', async ({ page }) => {
    await page.goto('/Cube/Area');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });

    const level = page.locator('.cube-search-item', { hasText: '层级' });
    await level.locator('.ant-select').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '省份' }).first().click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /搜\s*索/ }).click();
    await expect(page.getByText(/共\s*34\s*条/).first()).toBeVisible({ timeout: 15000 });

    const [kindResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/Cube/Area/chart/kind') && r.request().method() === 'GET',
        { timeout: 20000 },
      ),
      page.getByRole('button', { name: '地区分类' }).click(),
    ]);
    expect(kindResp.url()).toMatch(/[?&]Level=1/i);
    await expect(page.locator('.ant-modal-wrap:visible')).toBeVisible({ timeout: 10000 });
    const kindBody = await kindResp.json();
    const kindOption = kindBody?.data ?? kindBody;
    const kindValues = (kindOption?.series?.[0]?.data ?? []) as unknown[];
    const kindTotal = kindValues.reduce<number>((sum, value) => sum + Number(value ?? 0), 0);
    // 省份层级 34 条：省 23 + 直辖市 4 + 自治区 5 + 特别行政区 2
    expect(kindTotal).toBe(34);

    await page.keyboard.press('Escape');
    await expect(page.locator('.ant-modal-wrap:visible')).toHaveCount(0, { timeout: 5000 });

    const [mapResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/Cube/Area/chart/map') && r.request().method() === 'GET',
        { timeout: 20000 },
      ),
      page.getByRole('button', { name: '地区分布地图' }).click(),
    ]);
    expect(mapResp.url()).toMatch(/[?&]Level=1/i);
    const mapBody = await mapResp.json();
    expect(mapBody?.code ?? 0).toBe(0);
  });
});
