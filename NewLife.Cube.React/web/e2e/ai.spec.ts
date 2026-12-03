/**
 * AI 助手 + 通知铃铛 E2E（CMP-8 / CMP-7）
 *
 * 前置：被测实例需开启 AISwitch（系统设置 → 魔方设置 → AI 分类勾选 AISwitch），
 *       否则 AI 悬浮球不渲染（对齐 Vue 开关门控），相关用例自动跳过。
 *
 * AI 助手：悬浮按钮打开面板（空状态提示 + 快捷指令）→ 关闭恢复；
 *         发送消息渲染用户气泡 + 助手反馈（正常回复或错误提示），页面不崩；
 *         列表页显示"分析当前数据/系统诊断"快捷指令，表单页显示"帮我填表/分析当前记录"。
 * 协议与交互（确定性 Mock SSE）：流式增量渲染、Markdown 渲染与 XSS 净化、
 *         请求目标控制器与列表 _query、fill_form 预填表单、run_js 执行与结果回传。
 * 通知铃铛：顶栏按钮可见可点击，无 JS 错误（纯 UI 入口）。
 */
import { expect, test, type Page } from '@playwright/test';

/** 等待 AI 悬浮球（配置异步加载）；环境未开启 AISwitch 时整组跳过 */
async function waitAiReady(page: Page): Promise<void> {
  const hasFab = await page
    .locator('.cube-ai-fab')
    .waitFor({ state: 'attached', timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!hasFab, '环境未开启 AI（AISwitch）');
}

/** 打开 AI 面板 */
async function openAiPanel(page: Page): Promise<void> {
  await page.locator('.cube-ai-fab').click();
  await expect(page.locator('.cube-ai-panel')).toBeVisible({ timeout: 8000 });
}

/** 在 AI 面板输入并发送（Enter） */
async function sendAiMessage(page: Page, text: string): Promise<void> {
  const input = page.locator('.cube-ai-input input[type="text"]');
  await expect(input).toBeVisible({ timeout: 8000 });
  // 上一条回复结束前输入框禁用，等流式结束再发送
  await expect(input).toBeEnabled({ timeout: 10000 });
  await input.fill(text);
  await page.keyboard.press('Enter');
}

/** Node 侧 Base64 → UTF-8（校验请求体中的 _query） */
function decodeBase64Utf8(value: string): string {
  return Buffer.from(value, 'base64').toString('utf8');
}


test.describe('AI 助手（CMP-8）', () => {
  // 能力探测：未开启 AISwitch 的环境不渲染悬浮球，整组跳过（而非假失败）
  test.beforeEach(async ({ page }) => {
    await page.goto('/Admin/User');
    await page.waitForSelector('.ant-table-tbody tr.ant-table-row', { timeout: 20000 });
    // AI 配置异步加载（/Cube/GetAiConfig 返回后才渲染悬浮球），需等待而非立即 count，否则误判为未开启
    const hasFab = await page
      .locator('.cube-ai-fab')
      .waitFor({ state: 'attached', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    test.skip(!hasFab, '环境未开启 AI（AISwitch）');
  });

  test('悬浮按钮打开面板（列表页快捷指令），关闭后恢复', async ({ page }) => {
    const fab = page.locator('.cube-ai-fab');
    await expect(fab).toBeVisible({ timeout: 10000 });

    await page.evaluate(() => {
      (document.querySelector('.cube-ai-fab') as HTMLButtonElement | null)?.click();
    });
    await expect(page.locator('.cube-ai-panel')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('我是 AI 助手').first()).toBeVisible({ timeout: 8000 });

    // 列表页快捷指令：分析当前数据 + 系统诊断
    await expect(page.getByRole('button', { name: /分析当前数据/ }).first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /系统诊断/ }).first()).toBeVisible({ timeout: 8000 });

    // 关闭面板
    await page.evaluate(() => {
      (document.querySelector('.cube-ai-header-close') as HTMLButtonElement | null)?.click();
    });
    await expect(page.locator('.cube-ai-panel')).toBeHidden({ timeout: 8000 });
    await expect(page.locator('.cube-ai-fab')).toBeVisible({ timeout: 8000 });
  });

  test('表单页显示帮我填表快捷指令', async ({ page }) => {
    // 编辑表单页：URL 带 ?id= → 表单页 + 编辑态
    await page.goto('/Admin/User/Edit?id=1');
    await expect(page.locator('.cube-ai-fab')).toBeVisible({ timeout: 10000 });

    await page.evaluate(() => {
      (document.querySelector('.cube-ai-fab') as HTMLButtonElement | null)?.click();
    });
    await expect(page.locator('.cube-ai-panel')).toBeVisible({ timeout: 8000 });

    // 编辑表单页：帮我填表 + 分析当前记录 + 系统诊断
    await expect(page.getByRole('button', { name: /帮我填表/ }).first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /分析当前记录/ }).first()).toBeVisible({ timeout: 8000 });
  });

  test('发送消息渲染用户气泡与助手反馈，页面不崩', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/Admin/User');
    await expect(page.locator('.cube-ai-fab')).toBeVisible({ timeout: 10000 });
    await page.evaluate(() => {
      (document.querySelector('.cube-ai-fab') as HTMLButtonElement | null)?.click();
    });

    const input = page.locator('.cube-ai-input input[type="text"]');
    await expect(input).toBeVisible({ timeout: 8000 });
    await input.fill('你好');
    await page.keyboard.press('Enter');

    // 用户气泡回显输入文本
    await expect(page.locator('.cube-ai-row.user .cube-ai-bubble').first()).toContainText('你好', { timeout: 8000 });

    // 助手反馈出现（正常回复或错误提示均视为 UI 反馈），等待流式结束
    await expect(page.locator('.cube-ai-row:not(.user) .cube-ai-bubble').first()).toBeVisible({ timeout: 25000 });

    // 无 JS 控制台错误（favicon 404 忽略）
    expect(errors.filter((e) => !e.includes('favicon')), `控制台错误: ${errors.join('; ')}`).toEqual([]);
  });
});

test.describe('AI 助手协议与交互（CMP-8）', () => {
  test('SSE 内容按增量逐段渲染（流式输出）', async ({ page }) => {
    // 拦截 AiChat 并模拟分两段、间隔 2.5 秒到达的 SSE 流
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.includes('/Ai/AiChat')) return original(input as RequestInfo, init);

        const encoder = new TextEncoder();
        let ctrl!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            ctrl = c;
          },
        });
        const send = (content: string) =>
          ctrl.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'content_delta', content })}\n\n`));
        setTimeout(() => send('# 第一段\n\n正在分析'), 150);
        setTimeout(() => send('\n\n## 第二段\n\n分析完成'), 2500);
        setTimeout(() => ctrl.close(), 2900);

        return Promise.resolve(
          new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
        );
      }) as typeof window.fetch;
    });

    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '分析当前列表数据');

    const bubble = page.locator('.cube-ai-row:not(.user) .cube-ai-bubble').last();
    await expect(bubble).toContainText('第一段', { timeout: 6000 });
    await expect(bubble).not.toContainText('第二段');
    await expect(bubble).toContainText('第二段', { timeout: 10000 });
  });

  test('Markdown 正常渲染且原始 HTML 被净化（XSS 防护）', async ({ page }) => {
    await page.route('**/Ai/AiChat', async (route) => {
      const events = [
        {
          type: 'content_delta',
          content: '# 分析结果\n\n当前共有 **2** 条记录。\n\n<script>window.__aiXss = 1</script>\n\n```js\nconsole.log(1)\n```',
        },
        { type: 'message_done' },
      ];
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
      });
    });

    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '分析当前列表数据');

    const bubble = page.locator('.cube-ai-row:not(.user) .cube-ai-bubble').last();
    await expect(bubble.locator('h1')).toHaveText('分析结果');
    await expect(bubble.locator('strong')).toHaveText('2');
    await expect(bubble.locator('pre code')).toContainText('console.log(1)');
    await expect(page.locator('.cube-ai-panel')).not.toContainText('AI 服务已启用');
    // 原始 <script> 不得执行
    expect(await page.evaluate(() => (window as unknown as { __aiXss?: number }).__aiXss)).toBeUndefined();
  });

  test('请求携带正确目标控制器、页面类型与列表查询条件', async ({ page }) => {
    const bodies: Record<string, unknown>[] = [];
    await page.route('**/Ai/AiChat', async (route) => {
      bodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ type: 'content_delta', content: '收到' })}\n\ndata: ${JSON.stringify({ type: 'message_done' })}\n\n`,
      });
    });

    // 列表页：外部查询参数应编码进 _query，目标控制器不能是动作段
    await page.goto('/Admin/User?keyword=abc');
    await page.waitForSelector('.ant-table-tbody tr.ant-table-row', { timeout: 20000 });
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '分析当前列表数据');
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ area: 'Admin', controller: 'User', page: 'list' });
    expect(decodeBase64Utf8(String(bodies[0].query))).toContain('keyword=abc');

    // 表单页：controller 仍为 User（此前误传 Edit，导致后端解析不到实体工具）
    await page.goto('/Admin/User/Edit?id=1');
    await expect(page.locator('.cube-entity-card')).toBeVisible({ timeout: 15000 });
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '帮我填写当前表单');
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1]).toMatchObject({
      area: 'Admin',
      controller: 'User',
      page: 'form',
      mode: 'edit',
      id: 1,
    });

    // 详情页：page=detail，controller 仍为 User；不再显示「帮我填表」
    await page.goto('/Admin/User/Detail/1');
    await waitAiReady(page);
    await openAiPanel(page);
    await expect(page.getByRole('button', { name: /分析当前记录/ }).first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /帮我填表/ })).toHaveCount(0);
    await sendAiMessage(page, '分析当前记录');
    await expect.poll(() => bodies.length).toBe(3);
    expect(bodies[2]).toMatchObject({ area: 'Admin', controller: 'User', page: 'detail', id: 1 });
  });

  test('fill_form 工具结果预填当前表单', async ({ page }) => {
    await page.route('**/Ai/AiChat', async (route) => {
      const events = [
        { type: 'tool_call_start', toolCallId: 't1', name: 'fill_form' },
        {
          type: 'tool_call_done',
          toolCallId: 't1',
          name: 'fill_form',
          result: JSON.stringify({
            kind: 'fill_form',
            values: { Name: 'ai-fill-user', DisplayName: 'AI 填写' },
            skipped: [],
          }),
        },
        { type: 'content_delta', content: '已预填表单，请核对后保存。' },
        { type: 'message_done' },
      ];
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
      });
    });

    await page.goto('/Admin/User/Add');
    await expect(page.locator('.cube-entity-card')).toBeVisible({ timeout: 15000 });
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '帮我填写当前表单');

    // 成功提示 + 字段值真正写入 antd 表单
    await expect(page.getByText(/AI 已预填/).first()).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.cube-entity-card input').first()).toHaveValue('ai-fill-user');
    await expect(
      page.locator('.cube-form-inline-cell', { hasText: '昵称' }).first().locator('input'),
    ).toHaveValue('AI 填写');
  });

  test('run_js 浏览器脚本执行并回传结果到 /Ai/OperationResult', async ({ page }) => {
    let opBody: Record<string, unknown> | null = null;
    await page.route('**/Ai/OperationResult', async (route) => {
      opBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: 'ok' }),
      });
    });
    await page.route('**/Ai/AiChat', async (route) => {
      const events = [
        { type: 'run_js', checkpointId: 'cp1', script: "document.querySelectorAll('input').length" },
        { type: 'content_delta', content: '已读取页面。' },
        { type: 'message_done' },
      ];
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
      });
    });

    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '读取当前页面');

    await expect.poll(() => opBody?.checkpointId).toBe('cp1');
    const op = opBody as Record<string, unknown> | null;
    const parsed = JSON.parse(String(op?.result)) as { ok: boolean; value: string };
    expect(parsed.ok).toBe(true);
    expect(Number(parsed.value)).toBeGreaterThan(0);
  });
  test('后端非 2xx 时显示可读错误与启用提示', async ({ page }) => {
    await page.route('**/Ai/AiChat', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 500, message: 'AI 服务不可用' }),
      });
    });

    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '你好');

    const bubble = page.locator('.cube-ai-row:not(.user) .cube-ai-bubble').last();
    await expect(bubble).toContainText('AI 服务不可用', { timeout: 8000 });
    await expect(bubble).toContainText('请确认 AI 服务已启用', { timeout: 8000 });
    // 错误提示模板必须已插值，不能把 t(...) 原文显示给用户
    await expect(bubble).not.toContainText("{t('");
  });

  test('会话按页面隔离，同页多轮共享，清空只影响当前页', async ({ page }) => {
    const bodies: Record<string, unknown>[] = [];
    await page.route('**/Ai/AiChat', async (route) => {
      bodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ type: 'content_delta', content: 'ok' })}\n\ndata: ${JSON.stringify({ type: 'message_done' })}\n\n`,
      });
    });

    // 页面 A：同页两轮共享会话号
    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '第一轮');
    await expect.poll(() => bodies.length).toBe(1);
    const sidA = String(bodies[0].sessionId);
    expect(sidA).not.toBe('');
    await sendAiMessage(page, '第二轮');
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].sessionId).toBe(sidA);
    expect(await page.evaluate(() => sessionStorage.getItem('cube-ai-session:Admin/User'))).toBe(sidA);

    // 页面 B：不同路径使用不同会话号
    await page.goto('/Admin/Role');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '角色页问题');
    await expect.poll(() => bodies.length).toBe(3);
    const sidB = String(bodies[2].sessionId);
    expect(sidB).not.toBe(sidA);

    // 返回页面 A：会话号恢复
    await page.goto('/Admin/User');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '返回后的问题');
    await expect.poll(() => bodies.length).toBe(4);
    expect(bodies[3].sessionId).toBe(sidA);

    // 清空只重置当前页会话
    await page.locator('.cube-ai-header [title="清空会话"]').click();
    await expect(page.locator('.cube-ai-empty')).toBeVisible({ timeout: 8000 });
    await sendAiMessage(page, '清空后的问题');
    await expect.poll(() => bodies.length).toBe(5);
    const sidCleared = String(bodies[4].sessionId);
    expect(sidCleared).not.toBe(sidA);

    // 其他页面会话号不受影响
    await page.goto('/Admin/Role');
    await waitAiReady(page);
    await openAiPanel(page);
    await sendAiMessage(page, '角色页再问');
    await expect.poll(() => bodies.length).toBe(6);
    expect(bodies[5].sessionId).toBe(sidB);
  });

  test('后端 AI 主辅色注入 CSS 变量并驱动渐变', async ({ page }) => {
    await page.goto('/Admin/User');
    await waitAiReady(page);

    // 悬浮球（未打开面板时）已带 --ai-primary/--ai-secondary
    const fabPrimary = await page
      .locator('.cube-ai-fab')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--ai-primary').trim());
    const fabSecondary = await page
      .locator('.cube-ai-fab')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--ai-secondary').trim());
    expect(fabPrimary).toMatch(/^(#[0-9a-f]{3,8}|rgba?\(|hsl)/i);
    expect(fabSecondary).toMatch(/^(#[0-9a-f]{3,8}|rgba?\(|hsl)/i);

    await openAiPanel(page);
    const headerBg = await page
      .locator('.cube-ai-header')
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(headerBg).toContain('gradient');
  });
});

test.describe('通知铃铛（CMP-7）', () => {
  test('顶栏铃铛按钮可见可点击无错误', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/');
    const bell = page.locator('button[aria-label="通知"]');
    await expect(bell).toBeVisible({ timeout: 10000 });

    await page.evaluate(() => {
      (document.querySelector('button[aria-label="通知"]') as HTMLButtonElement | null)?.click();
    });
    await page.waitForTimeout(500);

    // 通知端点（/Cube/Notice/*）后端未实现时点击会产生一次 404，属 CMP-13 的预期降级路径，
    // 本用例只关心铃铛本身可见可点且不抛脚本错误
    const unexpected = errors.filter((e) => !e.includes('favicon') && !e.includes('Failed to load resource'));
    expect(unexpected, `控制台错误: ${unexpected.join('; ')}`).toEqual([]);
  });
});
