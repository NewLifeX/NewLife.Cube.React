/**
 * 全链路手工冒烟 E2E（《皮肤功能清单》§6.4）
 *
 * 把「登录 → 工作台 → 主题/语言 → 列表 → 搜索 → 新增 → 导出 → 消息中心 →
 * 个人中心/安全中心 → 退出」串成一条真实产品路径，每步都校验数据或请求，不做空断言。
 *
 * ⚠️ 本用例真实登录并退出，会吊销同一账号的服务端令牌；因此不继承 storageState，
 * 且由 playwright.config.ts 的 journey project 排在 session 之后单独执行。
 */
import { expect, test, type Page } from '@playwright/test';

// 全链路串行 10 步，默认 30s 不足以覆盖真实网络与下载
test.setTimeout(120_000);

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin';
const ROW = '.ant-table-tbody tr.ant-table-row';

/** 读取数字文本（去掉千分位/单位） */
function toNumber(text: string | null | undefined): number {
  return Number((text || '').replace(/[^\d]/g, ''));
}

/** 从分页栏读取「共 N 条」中的总数 */
function paginationTotal(text: string | null | undefined): number {
  const match = /共\s*([\d,]+)\s*条/.exec(text || '');
  return match ? Number(match[1].replace(/,/g, '')) : NaN;
}

/** 打开工作台并断言 KPI 是真实数值 */
async function expectWorkbench(page: Page): Promise<void> {
  await expect(page.getByText(/欢迎回到/).first()).toBeVisible({ timeout: 15000 });
  const kpi = page.locator('[data-key="userCount"] .cube-home-kpi-value');
  await expect(kpi).toBeVisible({ timeout: 15000 });
  const value = toNumber(await kpi.textContent());
  expect(value, `用户总数 KPI 应为真实数值，实际 ${await kpi.textContent()}`).toBeGreaterThan(0);
}

/** 切换语言并等待整页刷新 */
async function switchLanguage(page: Page, label: RegExp): Promise<void> {
  await page.getByRole('button', { name: /切换语言|language/i }).click();
  const item = page.locator('.ant-dropdown:visible').getByText(label);
  await expect(item).toBeVisible({ timeout: 10000 });
  await Promise.all([page.waitForEvent('load'), item.click()]);
}

/** 按关键字搜索列表，返回接口响应数据（用户 meta 当前不再下发关键字输入项，使用兼容的 q 查询参数） */
async function searchUser(page: Page, keyword: string): Promise<{ status: number; count: number }> {
  const responsePromise = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      r.url().includes('/api/Admin/User?') &&
      r.url().includes(`q=${encodeURIComponent(keyword)}`),
    { timeout: 15000 },
  );
  await page.goto(`/Admin/User?q=${encodeURIComponent(keyword)}`);
  const response = await responsePromise;
  const body = await response.json();
  return { status: response.status(), count: Array.isArray(body.data) ? body.data.length : -1 };
}

test('登录 → 工作台 → 列表/搜索/新增/导出 → 通知 → 个人/安全中心 → 退出', async ({ page }) => {
  const name = `journey-${Date.now()}`;
  let createdId: number | undefined;

  try {
    // ── 1. 登录 admin/admin → 工作台（KPI 真实数值） ─────────────────────────
    await page.goto('/login');
    await page.getByPlaceholder('用户名 / 邮箱 / 手机号').fill(ADMIN_USER);
    await page.getByPlaceholder('请输入密码').fill(ADMIN_PASS);
    const loginResponse = page.waitForResponse(
      (r) => r.url().includes('/Auth/Login') && r.request().method() === 'POST',
      { timeout: 15000 },
    );
    await page.getByRole('button', { name: '登 录' }).click();
    expect((await loginResponse).status()).toBe(200);
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });
    await expectWorkbench(page);
    await page.evaluate(() => localStorage.setItem('cube-form-surface', 'modal'));

    // ── 2. 主题深浅切换：根节点 data-cube-mode 与本地持久化同时变化 ─────────
    await expect(page.locator('body')).toHaveAttribute('data-cube-mode', 'light');
    const lightBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.locator('button.cube-header-action:has(.anticon-moon)').click();
    await expect(page.locator('body')).toHaveAttribute('data-cube-mode', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('cube-appearance-mode'))).toBe('dark');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(lightBackground);
    await page.locator('button.cube-header-action:has(.anticon-sun)').click();
    await expect(page.locator('body')).toHaveAttribute('data-cube-mode', 'light');

    // ── 3. 语言切换：英文侧栏/列头与 html lang 正确，再切回中文 ─────────────
    await page.goto('/Admin/User');
    await expect(page.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible({ timeout: 15000 });
    await switchLanguage(page, /English/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    // 后端中英文菜单翻译完整度随上游语言包变化，选一个当前确有英文译名的菜单断言
    await expect(page.locator('.cube-shell-menu')).toContainText('User online');
    await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible({ timeout: 15000 });
    await switchLanguage(page, /简体中文/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.locator('.cube-shell-menu')).toContainText('用户在线');
    await expect(page.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible({ timeout: 15000 });

    // ── 4. 实体列表：有数据行、分页与总数可见 ──────────────────────────────
    const listResponsePromise = page.waitForResponse(
      (r) => r.request().method() === 'GET' && r.url().includes('/api/Admin/User?'),
      { timeout: 15000 },
    );
    await page.goto('/Admin/User');
    await listResponsePromise;
    const totalCount = await page.evaluate(async () => {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/Admin/User?pageIndex=1&pageSize=20', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await response.json();
      return Number(body.page?.totalCount);
    });
    expect(totalCount).toBeGreaterThan(0);
    await expect(page.locator(ROW).first()).toBeVisible({ timeout: 15000 });
    const pager = page.locator('.cube-pagination-bar');
    await expect(pager).toBeVisible();
    expect(paginationTotal(await pager.textContent())).toBe(totalCount);

    // ── 5. 关键字搜索：接口带 q，结果数从有到 0 ───────────────────────────
    const before = await searchUser(page, name);
    expect(before.status).toBe(200);
    expect(before.count).toBe(0);
    await expect(page.locator(ROW)).toHaveCount(0, { timeout: 10000 });
    await expect(page.locator('.ant-table-tbody .ant-empty-description', { hasText: '暂无数据' }).first()).toBeVisible();

    // ── 6. 新增（只填必填项）→ 列表可查 ───────────────────────────────────
    await page.locator('.cube-page-actions').getByRole('button', { name: /新增/ }).click();
    const modal = page.locator('.ant-modal:visible');
    await expect(modal).toBeVisible({ timeout: 15000 });
    await modal.getByRole('textbox', { name: '名称' }).fill(name);
    const sexCell = modal.locator('.cube-form-inline-cell', { hasText: '性别' }).first();
    await sexCell.locator('.ant-select').click();
    await page.locator('.ant-select-dropdown:visible').getByText('男', { exact: true }).click();
    const createResponsePromise = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/Admin/User'),
      { timeout: 20000 },
    );
    await modal.getByRole('button', { name: /保\s*存/ }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status()).toBe(200);
    expect((await createResponse.json()).code).toBe(0);
    await expect(page.locator('.ant-modal:visible')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('.ant-message')).toBeVisible();

    const after = await searchUser(page, name);
    expect(after.status).toBe(200);
    expect(after.count).toBe(1);
    const createdRow = page.locator(ROW, { hasText: name }).first();
    await expect(createdRow).toBeVisible({ timeout: 10000 });
    createdId = Number(await createdRow.getAttribute('data-row-key'));
    expect(createdId).toBeGreaterThan(0);

    // ── 7. 导出 CSV：真实 download + 文件名 ───────────────────────────────
    await page.locator('.cube-toolbar').getByRole('button', { name: /高\s*级/ }).click();
    const exportRequest = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByText('导出 CSV').click();
    const [exportReq, download] = await Promise.all([exportRequest, downloadPromise]);
    expect(exportReq.url()).toContain('format=Csv');
    expect(download.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);

    // ── 8. 通知铃铛：真实 /Notify 响应，无数据时断言空态 ───────────────────
    const countPromise = page.waitForResponse((r) => r.url().includes('/Notify/Count'), { timeout: 15000 });
    const recentPromise = page.waitForResponse((r) => r.url().includes('/Notify/Recent'), { timeout: 15000 });
    await page.getByRole('button', { name: '通知' }).click();
    const [countResponse, recentResponse] = await Promise.all([countPromise, recentPromise]);
    expect(countResponse.status()).toBe(200);
    expect(recentResponse.status()).toBe(200);
    const unread = Number((await countResponse.json()).data?.count ?? 0);
    const recent = (await recentResponse.json()).data as unknown[];
    if (unread > 0) {
      await expect(page.locator('.ant-badge-count').first()).toHaveText(String(unread));
      expect(recent.length).toBeGreaterThan(0);
      await expect(page.locator('.cube-notice-item').first()).toBeVisible({ timeout: 10000 });
    } else {
      await expect(page.getByText('暂无通知').first()).toBeVisible({ timeout: 10000 });
    }

    // ── 9. 个人中心 / 安全中心：关键区块可见 ───────────────────────────────
    await page.goto('/profile');
    await expect(page.getByText('基础信息').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('登录次数').first()).toBeVisible();
    await page.getByRole('button', { name: '安全中心' }).click();
    await page.waitForURL('**/profile/security', { timeout: 15000 });
    await expect(page.getByText('修改密码').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('双重验证（MFA）').first()).toBeVisible();
    await expect(page.getByText('注销账号').first()).toBeVisible();
  } finally {
    // 新增数据用完即删（API 删除，不影响演示库既有数据）
    if (createdId) {
      const status = await page.evaluate(async (id) => {
        const token = localStorage.getItem('token');
        const res = await fetch(`/api/Admin/User/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        return res.status;
      }, createdId);
      expect([200, 204]).toContain(status);
    }
  }

  // ── 10. 退出登录 → 登录页；再访问 /Admin/User 被重定向登录 ─────────────
  await page.locator('.cube-user-trigger').first().click();
  await page.getByText('退出登录').click();
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 });
  await expect(page.getByPlaceholder('用户名 / 邮箱 / 手机号')).toBeVisible();

  await page.goto('/Admin/User');
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 });
  expect(page.url()).toContain('r=');
  await expect(page.getByPlaceholder('用户名 / 邮箱 / 手机号')).toBeVisible();
});
