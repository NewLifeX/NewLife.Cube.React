/**
 * 通用列表页 E2E（LIST 标准场景）
 *
 * 以 /Admin/User 为例验证：页面加载 / 列表展示 / 搜索 / 新增 / 编辑 / 删除 / 空错误状态。
 * 测试数据使用唯一前缀（ts-{时间戳}）保证隔离；删除用例先搜索定位目标（兼容分页）。
 *
 * 注意：表格启用 scroll.x 后 antd 会渲染隐藏的测量行（.ant-table-measure-row），
 * 数据行选择器统一使用 `tr.ant-table-row` 排除测量行。
 */
import { expect, test, type Page } from '@playwright/test';
import { buildZip } from './utils/zip';

const PREFIX = `e2e-${Date.now()}`;
const TABLE_TIMEOUT = 15000;
/** 数据行（排除 antd 测量行） */
const ROW = '.ant-table-tbody tr.ant-table-row';

/**
 * 打开用户列表并按关键字定位
 *
 * `/Admin/User` 搜索区包含关键字输入 `q`（紧邻搜索按钮），页面会把 URL 查询参数透传给接口。
 * 新建用户后按地址打开即可精确定位，不依赖分页与排序。
 *
 * @param page 页面对象
 * @param keyword 关键字（测试用户名前缀）
 */
async function gotoUserList(page: Page, keyword: string) {
  await page.goto(`/Admin/User?q=${encodeURIComponent(keyword)}`);
  await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
  await page.waitForTimeout(800);
}

/** 用户新增表单的显式必填枚举（性别），补齐后数字/字符串必填项才可通过校验 */
async function chooseRequiredSex(page: Page) {
  const cell = page.locator('.ant-modal:visible .cube-form-inline-cell', { hasText: '性别' }).first();
  await cell.locator('.ant-select').click();
  await page.locator('.ant-select-dropdown:visible').getByText('男', { exact: true }).click();
}

test.describe('通用列表页（/Admin/User）', () => {
  test('列表页加载无错误且展示数据', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Admin/User');
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: TABLE_TIMEOUT });
    const header = page.locator('.cube-page-head');
    await expect(header.locator('.cube-page-title')).toBeVisible();
    await expect(header.locator('.cube-page-desc')).toContainText(/共\s*\d+\s*条/);
    await expect(header).not.toContainText(/0x(?:01|02|04|08|20)/i);
    await expect(header.getByRole('button', { name: /新增/ })).toHaveCount(0);
    await expect(page.locator('.cube-toolbar-main').getByTestId('list-add')).toBeVisible();
    await expect(page.locator('.cube-search-keyword')).toBeVisible();
    await expect(page.locator('.cube-search-label', { hasText: /^用户$/ })).toHaveCount(0);
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });

  test('搜索按关键词过滤', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 等待加载完成（antd 加载中可能只有占位行），避免 rowsBefore 在数据未就绪时取样
    await page
      .waitForFunction(() => !document.querySelector('.ant-spin-spinning'), undefined, { timeout: 10000 })
      .catch(() => undefined);
    await page.waitForTimeout(300);
    const rowsBefore = await page.locator(ROW).count();
    const searchInput = page.locator('.cube-search-keyword');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('admin');
    const requestPromise = page.waitForRequest(
      (r) => /\/api\/Admin\/User\?/.test(r.url()) && /[?&](?:q|Q)=admin(?:&|$)/.test(r.url()),
      { timeout: 15000 },
    );
    await page.getByRole('button', { name: /搜\s*索/ }).click();
    await requestPromise;
    await page.waitForTimeout(800);
    const rows = page.locator(ROW);
    await expect(rows.first()).toContainText(/admin/i, { timeout: 10000 });
    expect(await rows.count()).toBeGreaterThan(0);
    expect(await rows.count()).toBeLessThanOrEqual(rowsBefore);
  });

  test('新增用户并出现在列表（刷新后仍可查）', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const name = `${PREFIX}-user`;
    await page.getByTestId('list-add').click();
    // 并发负载下 meta/表单渲染较慢，弹窗等待放宽到 15s
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 15000 });
    // 填写必填字段（用户名，主键已过滤，首个输入框为名称）
    await page.locator('.ant-modal input').first().fill(name);
    await chooseRequiredSex(page);
    await page.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.locator('.ant-message')).toBeVisible({ timeout: 15000 });
    // 按关键字 q 定位（后端生效，URL 参数透传），避免依赖不存在的搜索框
    await gotoUserList(page, name);
    await expect(page.locator(ROW, { hasText: name }).first()).toBeVisible({ timeout: 10000 });
    // 刷新页面后仍可查（后端落库，而非前端内存态）
    await page.reload();
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await expect(page.locator(ROW, { hasText: name }).first()).toBeVisible({ timeout: 10000 });
  });

  test('用户列合并头像、昵称、@账号，旧身份列不重复出现', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const headers = page.locator('.ant-table-thead th');
    await expect(headers.nth(1)).toHaveText('用户');
    for (const label of ['头像', '名称', '昵称', '手机', '邮件']) {
      await expect(page.locator('.ant-table-thead th', { hasText: new RegExp(`^${label}$`) })).toHaveCount(0);
    }

    const name = `${PREFIX}-nick`;
    await page.getByTestId('list-add').click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    await page.locator('.ant-modal input').first().fill(name);
    await chooseRequiredSex(page);
    await page.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.locator('.ant-modal:not([style*="display: none"])')).toHaveCount(0, { timeout: 8000 });

    await gotoUserList(page, name);
    const row = page.locator(ROW, { hasText: name }).first();
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row.locator('.cube-user-identity__avatar')).toBeVisible();
    await expect(row.locator('.cube-user-identity__name')).toHaveText(name);
    await expect(row.locator('.cube-user-identity__meta')).toHaveText(`@${name}`);
    await expect(row.locator('.cube-user-identity-link')).toHaveAttribute(
      'href',
      /\/Admin\/User\/Detail\/\d+/,
    );
  });

  test('编辑用户后值更新并刷新可查（防前端虚假编辑）', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 自建测试用户（仅填登录名），避免依赖预置数据
    const name = `${PREFIX}-edit`;
    await page.getByTestId('list-add').click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    await page.locator('.ant-modal input').first().fill(name);
    await chooseRequiredSex(page);
    await page.getByRole('button', { name: /保\s*存/ }).click();
    // 新增成功 → 弹窗关闭（失败则弹窗保持并显示错误）
    await expect(page.locator('.ant-modal:not([style*="display: none"])')).toHaveCount(0, { timeout: 8000 });

    // 按关键字 q 定位目标
    await gotoUserList(page, name);
    const row = page.locator(ROW, { hasText: name }).first();
    await expect(row).toBeVisible({ timeout: 10000 });
    // 记住行主键：改昵称后名称列只显示昵称，不能再用登录名做文本定位
    const rowKey = await row.getAttribute('data-row-key');

    // 编辑：断言登录名预填（从后端加载；修复前 camelCase↔PascalCase 不匹配导致全部为空）
    await row.getByRole('button', { name: '编辑' }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    await expect(page.locator('.ant-modal:visible input').first()).toHaveValue(name);

    // 修改昵称（DisplayName，非首字段）为唯一新值并保存（成功 → 弹窗关闭）
    const display2 = `${PREFIX}-改名`;
    // 账号级 ReactSetting 可能在并行用例中切换为 vertical（标签一行控件一行），按 placeholder 定位两种布局通用
    await page.locator('.ant-modal:visible input[placeholder="昵称"]').fill(display2);
    await page.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.locator('.ant-modal:not([style*="display: none"])')).toHaveCount(0, { timeout: 8000 });

    // 刷新页面重新定位：新昵称仍在列表（后端落库）
    await page.reload();
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const edited = page.locator(`${ROW}[data-row-key="${rowKey}"]`).first();
    await expect(edited).toContainText(display2, { timeout: 10000 });

    // 重新打开编辑：昵称预填为新值（证明编辑从后端详情加载，非前端缓存）
    await edited.getByRole('button', { name: '编辑' }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    await expect(page.locator('.ant-modal:visible input[placeholder="昵称"]')).toHaveValue(display2);
  });

  test('查看详情弹窗从后端加载，刷新后仍可查', async ({ page }) => {
    // 只读控制器（ReadOnlyEntityController）才有「查看」入口，用审计日志页验证详情弹窗
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const firstRow = page.locator(ROW).first();
    await expect(firstRow).toBeVisible({ timeout: TABLE_TIMEOUT });

    // 打开详情弹窗：字段标签与内容均渲染（非空白）
    await firstRow.getByRole('button', { name: '查看' }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    const modal = page.locator('.ant-modal:not([style*="display: none"])');
    await expect(modal.locator('.cube-audit-detail')).toBeVisible();
    await expect(modal.locator('.cube-audit-detail-article')).toBeVisible();
    await expect(modal.locator('.cube-audit-detail-hero')).toBeVisible();
    // 关闭详情
    await modal.locator('.ant-modal-close').click();
    await expect(modal).toHaveCount(0, { timeout: 8000 });

    // 刷新后再次打开，仍能从后端加载详情
    await page.reload();
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator(ROW).first().getByRole('button', { name: '查看' }).click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    const modal2 = page.locator('.ant-modal:not([style*="display: none"])');
    await expect(modal2.locator('.cube-audit-detail')).toBeVisible();
    await expect(modal2.locator('.cube-audit-detail-article')).toBeVisible();
    // 清理：关闭弹窗，避免影响后续用例
    await modal2.locator('.ant-modal-close').click().catch(() => undefined);
  });

  test('删除新增用户', async ({ page }) => {
    // 自建数据再删除：不依赖前序用例创建的用户——Playwright 重试会新建 worker，
    // 模块级 PREFIX 随 Date.now() 变化，按旧前缀搜索会找不到数据（2026-11-22 实测）
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const name = `${PREFIX}-del`;
    await page.getByTestId('list-add').click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 15000 });
    await page.locator('.ant-modal input').first().fill(name);
    await chooseRequiredSex(page);
    await page.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.locator('.ant-modal:not([style*="display: none"])')).toHaveCount(0, { timeout: 8000 });

    await gotoUserList(page, name);
    const rows = page.locator(ROW, { hasText: name });
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    await rows.first().getByRole('button', { name: '删除' }).click();
    // 危险操作二次确认（Popconfirm）
    await page.locator('.ant-popover:visible').getByRole('button', { name: /删\s*除/ }).click();
    await expect(page.locator('.ant-message')).toBeVisible({ timeout: 8000 });
    await expect(rows).toHaveCount(before - 1, { timeout: 10000 });
  });

  test('工具栏刷新重新拉取列表', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });

    const request = page.waitForRequest(
      (r) => r.url().includes('/api/Admin/User?') && r.method() === 'GET',
      { timeout: 15000 },
    );
    await page.getByRole('button', { name: '刷新' }).click();
    expect((await request).url()).toContain('/api/Admin/User?');
  });

  test('空状态（不存在的实体 → 404）', async ({ page }) => {
    await page.goto('/NoSuchEntity/XYZ');
    // 完全未知的地址进入 404 状态页，不再是接口型/无元数据说明页
    await expect(page.getByText('页面走丢了').first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('404').first()).toBeVisible();
  });

  test('导出 CSV 触发文件下载', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 导出收纳在「高级」菜单内（规范 §7.8）
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    const menu = page.locator('.ant-dropdown:not(.ant-dropdown-hidden)');
    const menuItems = menu.locator('.ant-dropdown-menu-item');
    await expect(menuItems.first()).toBeVisible({ timeout: 5000 });
    expect(await menuItems.evaluateAll((items) => items.every((el) => !!el.querySelector('svg')))).toBe(true);
    for (const format of ['xlsx', 'csv', 'json', 'xml', 'zip']) {
      await expect(menu.locator(`[data-format-icon="${format}"]`)).toHaveCount(1);
    }
    const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
    await page.getByText('导出 CSV').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename().toLowerCase()).toContain('.csv');
  });

  test('导出 Excel 触发 xlsx 下载且携带当前查询条件', async ({ page }) => {
    // Log 页搜索区保留关键字框；这里用「类别」下拉设置条件，验证导出携带当前筛选
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 先搜索设置查询条件（类别 → Category 参数），验证导出基于当前查询而非整表
    await page.locator('.cube-search-panel').getByRole('combobox').first().click();
    await page.locator('.ant-select-item-option:visible').filter({ hasText: 'AI' }).first().click();
    await page.getByRole('button', { name: /搜\s*索/ }).click();
    await page.waitForTimeout(800);
    // 导出收纳在「高级」菜单内（规范 §7.8）
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    const reqPromise = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByText('导出 Excel').click();
    const [req, download] = await Promise.all([reqPromise, downloadPromise]);
    expect(download.suggestedFilename().toLowerCase()).toContain('.xlsx');
    // 导出请求携带当前搜索条件（Category），而非整表导出
    expect(req.url()).toContain('Category=AI');
  });

  test('导出 Zip 触发 zip 下载且携带当前查询条件', async ({ page }) => {    // Log 页用「类别」下拉设置查询条件
    await page.goto('/Admin/Log');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 先搜索设置查询条件，验证导出基于当前查询而非整表
    await page.locator('.cube-search-panel').getByRole('combobox').first().click();
    await page.locator('.ant-select-item-option:visible').filter({ hasText: 'AI' }).first().click();
    await page.getByRole('button', { name: /搜\s*索/ }).click();
    await page.waitForTimeout(800);
    // 导出收纳在「高级」菜单内（规范 §7.8）
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    const reqPromise = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByText('导出 Zip').click();
    const [req, download] = await Promise.all([reqPromise, downloadPromise]);
    expect(download.suggestedFilename().toLowerCase()).toContain('.zip');
    expect(req.url()).toContain('Category=AI');
  });

  test('导入 CSV 新增用户并落库', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const name = `e2e-import-${Date.now()}`;
    // 显式给出主键：导入走实体 Merge（按主键/唯一索引匹配合并），无主键列时可能命中并改写已有行
    // （实测会覆盖环境管理员账号），给定不冲突的高位主键可确保只新增。
    const id = 9_100_000 + (Date.now() % 800_000);
    // CSV 首行为表头（字段名），后续行为数据
    const csv = `Id,Name,DisplayName,Password\n${id},${name},导入测试,admin123\n`;
    const buffer = Buffer.from(csv, 'utf-8');
    // 导入收纳在「高级」菜单内（规范 §7.8），触发隐藏文件选择框并上传
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    await page.getByText('导入 Excel/Json/Zip').click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'users.csv',
      mimeType: 'text/csv',
      buffer,
    });
    // 导入完成后弹出结果汇总弹窗（C-07：导入结果明细）
    const resultDialog = page.locator('.ant-modal:visible').filter({ hasText: /导入完成|导入失败/ });
    await expect(resultDialog).toBeVisible({ timeout: 15000 });
    await resultDialog.getByRole('button', { name: /确\s*定/ }).click();
    // 按关键字 q 确认落库（与其它导入用例一致；导入行可能不在当前页）
    await gotoUserList(page, name);
    // 名称列优先显示昵称（CSV 导入的 DisplayName），用户名仅用于搜索定位
    await expect(page.locator('.ant-table-tbody').getByText('导入测试').first()).toBeVisible({ timeout: 10000 });
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const name = `e2e-zip-${Date.now()}`;
    // 显式主键避免 Merge 命中已有行（同 CSV 用例）
    const id = 9_800_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;
    const zip = buildZip([{ name: 'users.csv', content: csv }]);

    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    await page.getByText('导入 Excel/Json/Zip').click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: zip,
    });

    // C-07：Zip 必须能自动识别并解包导入，结果弹窗给出汇总
    const resultDialog = page.locator('.ant-modal:visible').filter({ hasText: /导入完成|导入失败/ });
    await expect(resultDialog).toBeVisible({ timeout: 20000 });
    await expect(resultDialog.getByText(/成功/)).toBeVisible();
    await resultDialog.getByRole('button', { name: /确\s*定/ }).click();

    // 落库校验：按用户名搜索能查到导入行
    await page.goto(`/Admin/User?q=${encodeURIComponent(name)}`);
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await expect(page.locator('.ant-table-tbody').getByText('Zip导入').first()).toBeVisible({ timeout: 15000 });
  });

  test('导出 JSON / XML 各触发一次对应格式下载', async ({ page }) => {
    // 使用用户列表的单条结果验证格式，避免审计日志全量导出体积过大触发 20s 超时
    await page.goto('/Admin/User?q=admin');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    for (const [label, ext] of [
      ['导出 JSON', '.json'],
      ['导出 XML', '.xml'],
    ] as const) {
      await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByText(label).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename().toLowerCase()).toContain(ext);
    }
  });

  test('删除全部：带查询条件时可用并弹二次确认', async ({ page }) => {
    // 用不存在的关键字，确保即使确认也删不到真实数据
    await page.goto(`/Admin/User?q=e2e-none-${Date.now()}`);
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT }).catch(() => undefined);
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    await page.getByText('删除全部', { exact: true }).click();
    const confirm = page.locator('.ant-modal-confirm');
    await expect(confirm).toBeVisible({ timeout: 8000 });
    await expect(confirm).toContainText(/删除|确定/);
    await confirm.getByRole('button', { name: /取\s*消/ }).click();
    await expect(confirm).toHaveCount(0);
  });

  test('清空数据表：仅开发模式显示并弹二次确认', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    await page.getByText('清空数据表', { exact: true }).click();
    const confirm = page.locator('.ant-modal-confirm');
    await expect(confirm).toBeVisible({ timeout: 8000 });
    await confirm.getByRole('button', { name: /取\s*消/ }).click();
    await expect(confirm).toHaveCount(0);
  });

  test('分页器渲染且可翻页', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const pager = page.locator('.ant-pagination');
    await expect(pager).toBeVisible();
    // 数据量足够时有第 2 页，点击并断言激活页码
    const page2 = pager.locator('.ant-pagination-item-2');
    if (await page2.isVisible().catch(() => false)) {
      await page2.click();
      await page.waitForTimeout(800);
      await expect(pager.locator('.ant-pagination-item-active')).toContainText('2');
    }
  });

  test('新增弹窗空提交被校验拦截', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.getByTestId('list-add').click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    // 不填用户名直接保存 → 前端必填校验 或 后端错误提示（至少其一出现，拦截提交）
    await page.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.locator('.ant-form-item-explain-error, .ant-message').first()).toBeVisible({ timeout: 8000 });
    // 弹窗未被关闭（说明未提交成功）
    await expect(page.locator('.ant-modal:not([style*="display: none"])')).toBeVisible();
  });

  test('批量删除选中用户', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 先新增两个测试用户
    for (let i = 0; i < 2; i++) {
      const name = `${PREFIX}-bd${i}`;
      await page.getByTestId('list-add').click();
      await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
      await page.locator('.ant-modal input').first().fill(name);
      await chooseRequiredSex(page);
      await page.getByRole('button', { name: /保\s*存/ }).click();
      await expect(page.locator('.ant-message')).toBeVisible({ timeout: 8000 });
    }
    // 按名称定位本次创建的行再勾选：直接勾「前两行」会误删演示库里的管理员账号
    // （默认按编号倒序，最新行是环境账号），导致后续依赖登录的用例全部失败
    await gotoUserList(page, `${PREFIX}-bd`);
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    const rows = page.locator(ROW);
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    let checked = 0;
    for (let i = 0; i < count && checked < 2; i++) {
      const row = rows.nth(i);
      if (!(await row.innerText()).includes(`${PREFIX}-bd`)) continue;
      await row.locator('input[type="checkbox"]').check({ timeout: 5000 });
      checked++;
    }
    expect(checked, '未找到本次创建的两个测试用户').toBe(2);
    // 点击工具栏「删除选中」（选中行后出现）→ Popconfirm 确认
    await page.getByRole('button', { name: /删除选中/ }).click();
    const confirmBtn = page.locator('.ant-popover').getByRole('button', { name: /删\s*除/ }).first();
    await confirmBtn.click();
    await expect(page.locator('.ant-message')).toBeVisible({ timeout: 8000 });
  });

  test('无图表数据的页面不显示 表格/图表 视图切换', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // /Admin/User 无图表数据（canChart=false），Segmented 视图切换不渲染，表格仍可见
    await expect(page.locator('.ant-segmented')).toHaveCount(0);
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: TABLE_TIMEOUT });
  });

  test('列表页纵向与横向滚动可用（滚动回归）', async ({ page }) => {
    // 固定较小视口，确保列表内容超高、表格超宽，从而触发内部滚动
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    // 等待加载完成（antd 加载中可能只有占位行），避免滚动度量在数据未就绪时取样
    await page
      .waitForFunction(() => !document.querySelector('.ant-spin-spinning'), undefined, { timeout: 10000 })
      .catch(() => undefined);
    await page.waitForTimeout(300);

    // 纵向：.cube-shell-body 是唯一滚动容器（overflow-y:auto），内容超高时可滚动到底露出分页
    const vScroll = await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('.cube-shell-body');
      if (!body) return { ok: false, reason: 'no-scroll-body' };
      const overflow = getComputedStyle(body).overflowY;
      if (body.scrollHeight <= body.clientHeight)
        return { ok: false, reason: 'content-not-taller', sh: body.scrollHeight, ch: body.clientHeight, overflow };
      body.scrollTop = 999999;
      return { ok: body.scrollTop > 0, sh: body.scrollHeight, ch: body.clientHeight, top: body.scrollTop, overflow };
    });
    expect(vScroll.ok, `纵向滚动异常: ${JSON.stringify(vScroll)}`).toBeTruthy();

    // 横向：表格内容超宽时 .ant-table-content（overflow-x:auto）可横向滚动
    const hScroll = await page.evaluate(() => {
      const t = document.querySelector<HTMLElement>('.ant-table-content');
      if (!t) return { ok: false, reason: 'no-table-content' };
      const overflow = getComputedStyle(t).overflowX;
      if (t.scrollWidth <= t.clientWidth)
        return { ok: false, reason: 'table-not-wider', sw: t.scrollWidth, cw: t.clientWidth, overflow };
      t.scrollLeft = 500;
      return { ok: t.scrollLeft > 0, sw: t.scrollWidth, cw: t.clientWidth, left: t.scrollLeft, overflow };
    });
    expect(hScroll.ok, `横向滚动异常: ${JSON.stringify(hScroll)}`).toBeTruthy();
  });

  test('新增弹窗按字段分类分组展示（分区或 Tabs）', async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector(ROW, { timeout: TABLE_TIMEOUT });
    await page.getByTestId('list-add').click();
    await page.waitForSelector('.ant-modal:not([style*="display: none"])', { timeout: 8000 });
    // 字段带 Category → 弹窗内按分类分区展示（2~3 分类默认 sections，preset 强制 tabs 时仍为标签页）
    const sections = page.locator('.ant-modal:visible .cube-form-section-title');
    const tabs = page.locator('.ant-modal:visible .ant-tabs-tab');
    await expect
      .poll(async () => (await sections.count()) + (await tabs.count()), { timeout: 8000 })
      .toBeGreaterThan(1);
    if (await tabs.count()) {
      const labels = await tabs.allTextContents();
      await tabs.nth(1).click();
      await expect(page.locator('.ant-modal:visible .ant-tabs-tab-active')).toHaveText(labels[1]);
    } else {
      await expect(sections.nth(1)).toBeVisible();
    }
    // 关闭弹窗，避免影响后续用例
    await page.locator('.ant-modal:visible button:has-text("取 消")').click();
  });
});
