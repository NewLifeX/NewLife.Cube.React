/**
 * 用户表单字段控件 E2E（对齐 MVC 表单行为）
 *
 * 覆盖：性别枚举下拉、生日纯日期、角色组多选、备注 wangEditor 富文本。
 * 新增弹窗字段按 Category 分 Tabs（常规设置/登录信息/扩展），跨 Tab 交互需先点击对应标签。
 */
import { expect, test } from '@playwright/test';

const TABLE_TIMEOUT = 15000;
const ROW = '.ant-table-tbody tr.ant-table-row';

/** 按标签文本定位表单字段所在单元格，再取控件 */
function fieldCell(page: import('@playwright/test').Page, label: string) {
  return page.locator('.ant-modal').locator('.cube-form-inline-cell', { hasText: label }).first();
}

test.describe('用户表单字段控件（/Admin/User 新增弹窗）', () => {
  test('性别枚举渲染下拉且选项为 未知/男/女', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });

    // 常规设置 Tab（默认激活）内性别字段
    const cell = fieldCell(page, '性别');
    const select = cell.locator('.ant-select');
    await expect(select).toBeVisible({ timeout: 8000 });
    // 点击展开选项
    await select.click();
    const dropdown = page.locator('.ant-select-dropdown:visible');
    await expect(dropdown.getByText('未知').first()).toBeVisible({ timeout: 5000 });
    await expect(dropdown.getByText('男').first()).toBeVisible();
    await expect(dropdown.getByText('女').first()).toBeVisible();
    // 选择「男」回填（antd v6 单选选中值渲染在 content-has-value）
    await dropdown.getByText('男').first().click();
    await expect(cell.locator('.ant-select-content-has-value')).toHaveText('男');
  });

  test('生日渲染纯日期选择（无时间）', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });

    const cell = fieldCell(page, '生日');
    const picker = cell.locator('.ant-picker');
    await expect(picker).toBeVisible({ timeout: 8000 });
    // 打开日期面板并选一个日期
    await picker.click();
    const panel = page.locator('.ant-picker-dropdown:visible');
    // 纯日期面板不含时间列（showTime 会有 .ant-picker-time-panel）
    await expect(panel.locator('.ant-picker-time-panel')).toHaveCount(0);
    // 选中今天（面板今日按钮）
    await panel.locator('.ant-picker-cell-today, .ant-picker-today-btn').first().click().catch(async () => {
      await panel.locator('.ant-picker-cell:not(.ant-picker-cell-out-view)').first().click();
    });
    // 回填值应为纯日期 yyyy-MM-dd
    const input = picker.locator('input');
    await expect(input).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('角色组渲染多选下拉', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });

    // 切到「登录信息」Tab
    // 新元数据按分组内联展示（sections），若仍为 Tabs 形态则先切换
    const loginTab = page.locator('.ant-modal .ant-tabs-tab', { hasText: '登录信息' });
    if (await loginTab.count()) await loginTab.first().click();
    const cell = fieldCell(page, '角色组');
    const select = cell.locator('.ant-select');
    await expect(select).toBeVisible({ timeout: 8000 });
    // 多选模式：antd 多选带 .ant-select-multiple
    await expect(cell.locator('.ant-select-multiple')).toHaveCount(1);
    // 展开并等待选项渲染（count 不自动等待，需先 expect 可见）
    await select.click();
    const dropdown = page.locator('.ant-select-dropdown:visible');
    const options = dropdown.locator('.ant-select-item-option');
    await expect(options.first()).toBeVisible({ timeout: 5000 });
    const count = await options.count();
    expect(count).toBeGreaterThan(0);
    // 勾选第一个角色，选中 tag 出现在 content-item（antd v6 结构）
    await options.nth(0).click();
    const firstLabel = (await options.nth(0).textContent())?.trim() ?? '';
    const tags = cell.locator('.ant-select-content .ant-select-selection-item');
    await expect(tags.first()).toBeVisible({ timeout: 5000 });
    expect((await tags.first().textContent())?.trim()).toBe(firstLabel);
  });

  test('备注渲染 wangEditor 富文本（工具栏 + 编辑区）', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });

    // 切到「扩展」Tab
    const extraTab = page.locator('.ant-modal .ant-tabs-tab', { hasText: '扩展' });
    if (await extraTab.count()) await extraTab.first().click();
    const cell = fieldCell(page, '备注');
    // wangEditor 工具栏容器（.w-e-toolbar）+ 编辑区（.w-e-text-container）
    await expect(cell.locator('.w-e-toolbar')).toBeVisible({ timeout: 8000 });
    await expect(cell.locator('.w-e-text-container')).toBeVisible();
  });
});

test.describe('用户编辑保存（Id 命名兼容）', () => {
  test('修改昵称与主角色后保存成功，回读一致', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });

    const name = `e2e-edit-${Date.now()}`;
    const create = await page.evaluate(async (userName) => {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/Admin/User', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          Name: userName,
          DisplayName: '编辑前',
          Password: 'admin123',
          RoleId: 5,
          Enable: true,
        }),
      });
      return { status: res.status, body: await res.json() };
    }, name);
    expect(create.status).toBe(200);
    expect(create.body.code, create.body.message).toBe(0);
    const id = create.body.data.id as number;

    try {
      await page.goto(`/Admin/User/Edit?id=${id}`);
      // 详情异步回填会覆盖表单值：先等昵称回填为初始值，再编辑，避免输入被晚到的 setFieldsValue 冲掉
      const nickInput = page.getByRole('textbox', { name: '昵称' });
      await expect(nickInput).toHaveValue('编辑前', { timeout: 10000 });
      await nickInput.fill('编辑后');
      const loginTab = page.locator('.ant-tabs-tab', { hasText: '登录信息' });
      if (await loginTab.count()) await loginTab.first().click();

      // 表单内下拉顺序：性别、地区、主角色、角色组、部门
      await page.locator('.ant-form-item .ant-select').nth(2).click();
      await page.locator('.ant-select-dropdown:visible').getByText('普通用户', { exact: true }).click();

      await page.getByRole('button', { name: /保\s*存/ }).first().click();
      // 保存成功会提示并返回列表；失败则停留在编辑页
      await page.waitForURL((url) => url.pathname === '/Admin/User', { timeout: 20000 });

      const detail = await page.evaluate(async (userId) => {
        const token = localStorage.getItem('token');
        const res = await fetch(`/api/Admin/User/${userId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        return { status: res.status, body: await res.json() };
      }, id);
      expect(detail.status).toBe(200);
      // 保存成功后立即回读，可能命中后端实体缓存中的旧值（并发列表查询回填缓存的竞态），轮询等待写入可见
      await expect
        .poll(
          async () => {
            const current = await page.evaluate(async (userId) => {
              const token = localStorage.getItem('token');
              const res = await fetch(`/api/Admin/User/${userId}`, {
                headers: { Authorization: `Bearer ${token}` },
              });
              return (await res.json()).data as { displayName?: string; roleId?: number };
            }, id);
            return { displayName: current?.displayName, roleId: current?.roleId };
          },
          { timeout: 10000, intervals: [250, 500, 1000] },
        )
        .toEqual({ displayName: '编辑后', roleId: 3 });
    } finally {
      await page.evaluate(async (userId) => {
        const token = localStorage.getItem('token');
        await fetch(`/api/Admin/User/${userId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      }, id);
    }
  });
});
