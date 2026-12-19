/**
 * README 界面截图采集脚本（React 皮肤）
 *
 * 用法：
 *   1. 构建皮肤：cd NewLife.Cube.React/web && pnpm build
 *   2. 构建宿主：dotnet build UserCenter/UserCenter.csproj（把 wwwroot 嵌入程序集）
 *   3. 启动 UserCenter：Bin/UserCenter/UserCenter.exe --urls http://localhost:5050
 *   4. cd NewLife.Cube.React/web && node e2e/capture-screenshots.mjs
 *
 * 演示数据通过 /api/Admin/User 写入（用户名 shot_ 前缀，截图后按返回主键清理）。
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/*.png（桌面 1728×900，登录卡片裁切，移动 390×844）
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5050';
const WEB_ROOT = path.resolve(process.cwd());
const REPO_ROOT = path.resolve(WEB_ROOT, '..', '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const LANG_KEY = 'cube-language';
const THEME_KEY = 'cube-react-theme';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };
/** 本机未安装 Playwright 对应浏览器时，可用环境变量指向系统 Chrome（CI 仍用默认浏览器） */
const CHROMIUM_EXECUTABLE = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '';

/** 列表列偏好：隐藏次要列，保证 1728 宽度内表格完整可读 */
const COLUMN_PREFS = {
  order: ['Id', 'Name', 'DisplayName', 'Sex', 'Mobile', 'RoleName', 'Enable'],
  hidden: ['AvatarImage', 'Mail', 'AreaName', 'RoleNames', 'DepartmentName', 'Logins', 'LastLogin', 'OnlineTime'],
  fixed: {},
};

const log = (...args) => console.log('[shots]', ...args);

const SEED_USERS = [
  { Name: 'shot_zhangming', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'shot_lijing', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'shot_wanghao', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'shot_zhaoxue', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
  { Name: 'shot_chenchen', DisplayName: '陈晨', Sex: 1, Age: 30, Mobile: '13800000005', Enable: true },
  { Name: 'shot_zhouyue', DisplayName: '周悦', Sex: 2, Age: 24, Mobile: '13800000006', Enable: true },
  { Name: 'shot_sunlei', DisplayName: '孙磊', Sex: 1, Age: 31, Mobile: '13800000007', Enable: true },
  { Name: 'shot_wuxin', DisplayName: '吴欣', Sex: 2, Age: 27, Mobile: '13800000008', Enable: true },
  { Name: 'shot_zhengshuang', DisplayName: '郑爽', Sex: 1, Age: 29, Mobile: '13800000009', Enable: true },
  { Name: 'shot_fengyu', DisplayName: '冯宇', Sex: 2, Age: 33, Mobile: '13800000010', Enable: true },
  { Name: 'shot_xulei', DisplayName: '徐蕾', Sex: 1, Age: 25, Mobile: '13800000011', Enable: true },
  { Name: 'shot_hanmei', DisplayName: '韩梅', Sex: 2, Age: 28, Mobile: '13800000012', Enable: true },
];

const AI_ANSWER = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **10** 名用户，平均年龄 29.5 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 10 |',
        '| 平均年龄 | 29.5 |',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
        'The current list has **10** users, average age 29.5, all enabled.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 10 |',
        '| Average age | 29.5 |',
  ].join('\n'),
};

async function settle(page, ms = 600) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

/** 等待页面字体加载，避免截图文字抖动 */
async function readyFonts(page) {
  await page
    .evaluate(() => (document.fonts ? document.fonts.ready : Promise.resolve()))
    .catch(() => {});
}

/** 隐藏加载失败的图片（演示站 Logo 指向外网 favicon，离线会显示 alt 文本） */
async function hideBrokenImages(page) {
  await page
    .evaluate(() => {
      document.querySelectorAll('img').forEach((img) => {
        if (!img.complete || img.naturalWidth === 0) img.style.visibility = 'hidden';
      });
    })
    .catch(() => {});
}

async function shot(page, dir, name, clip) {
  await readyFonts(page);
  await hideBrokenImages(page);
  await page.mouse.move(0, 0);
  // 让 Tooltip 等浮层在鼠标移开后淡出，避免遮挡截图
  await page.waitForTimeout(500);
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(dir)}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

/** 登录页只保留卡片与少量留白 */
async function shotLogin(page, dir) {
  const card = page.locator('.cube-auth-card').first();
  const box = await card.boundingBox().catch(() => null);
  if (!box) return shot(page, dir, 'login');
  const pad = 12;
  const viewport = page.viewportSize();
  const clip = {
    x: Math.max(0, Math.round(box.x - pad)),
    y: Math.max(0, Math.round(box.y - pad)),
    width: Math.round(box.width + pad * 2),
    height: Math.round(box.height + pad * 2),
  };
  if (viewport) {
    clip.width = Math.min(clip.width, viewport.width - clip.x);
    clip.height = Math.min(clip.height, viewport.height - clip.y);
  }
  return shot(page, dir, 'login', clip);
}

async function login(page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#username').waitFor({ timeout: 30000 });
  await page.locator('#username').fill('admin');
  await page.locator('#password').fill('admin');
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 30000 });
  await page.locator('.cube-home-grid').waitFor({ timeout: 30000 });
  await settle(page, 1200);
}

/** 解析列表接口返回的行数组 */
function rowsOf(json) {
  const data = json?.data ?? json?.rows ?? json;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

async function listAll(page, type) {
  const res = await page.request.get(`/api/${type}?pageIndex=1&pageSize=100`);
  if (!res.ok()) return [];
  return rowsOf(await res.json().catch(() => null));
}

/** 清理同名演示用户后写入用户数据，返回新建行的主键 */
async function seed(page) {
  for (const name of SEED_USERS.map((x) => x.Name)) {
    for (const row of await listAll(page, 'Admin/User')) {
      if ((row?.name ?? row?.Name) === name && row?.id != null) await page.request.delete(`/api/Admin/User/${row.id}`);
    }
  }

  const ids = [];
  for (const row of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: row });
    const json = await res.json().catch(() => null);
    const id = json?.data?.id ?? json?.data?.Id;
    if (id != null) ids.push(id);
  }
  log(`演示数据已写入：${ids.length} 名用户`);
  return ids;
}

/** 截图后按主键清理演示用户，避免污染示例库 */
async function cleanup(page, ids) {
  for (const id of ids) await page.request.delete(`/api/Admin/User/${id}`).catch(() => {});
  if (ids.length) log(`演示数据已清理：${ids.length} 名用户`);
}

/** 开启 AISwitch（/api/Admin/Cube 配置对象） */
async function enableAi(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return false;
  const json = await res.json().catch(() => null);
  const model = json?.data?.data ?? json?.data;
  if (!model || typeof model !== 'object') return false;
  if (model.aiSwitch === true) return true;
  model.aiSwitch = true;
  const put = await page.request.put('/api/Admin/Cube', { data: model });
  return put.ok();
}

function mockAi(page, lang) {
  const answer = AI_ANSWER[lang] ?? AI_ANSWER['zh-CN'];
  return page.route('**/Ai/AiChat', async (route) => {
    const events = [
      { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
      { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":6}' },
      { type: 'content_delta', content: answer },
      { type: 'message_done' },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
}

async function waitWorkbench(page) {
  await page.locator('.cube-home-grid').waitFor({ timeout: 30000 });
  await page
    .waitForFunction(() => document.querySelectorAll('.cube-home-kpi-card').length >= 3, null, { timeout: 20000 })
    .catch(() => {});
  // 性能监控每 5s 追加一个点，曲线至少 2 个点才渲染
  await page.waitForTimeout(11500);
  await settle(page, 400);
}

/** 列表切到 10 条/页并回到顶部，让截图从页头开始、一屏容纳演示数据 */
async function layoutList(page) {
  const sizeSelect = page.locator('.ant-pagination-options .ant-select').first();
  if (await sizeSelect.isVisible().catch(() => false)) {
    await sizeSelect.click();
    const option = page.locator('.ant-select-item-option').filter({ hasText: '10' }).first();
    if (await option.isVisible().catch(() => false)) await option.click();
    else await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0;
  });
  await page.waitForTimeout(400);
}

/** 新增弹窗填入演示值（占位符随语言变化，按语言取文案） */
async function fillDemoForm(page, isZh) {
  const modal = page.locator('.ant-modal:visible').first();
  const values = [
    [isZh ? '名称' : 'Name', '陈小雨'],
    [isZh ? '密码' : 'Password', 'e2e12345'],
    [isZh ? '昵称' : 'Nickname', '陈小雨'],
    [isZh ? '年龄' : 'Age', '18'],
    [isZh ? '邮件' : 'Mail', 'e2e@example.com'],
    [isZh ? '手机' : 'Mobile', '13800138000'],
  ];
  for (const [placeholder, value] of values) {
    const input = modal.locator(`input[placeholder="${placeholder}"]`).first();
    if (await input.isVisible().catch(() => false)) await input.fill(value);
  }
}

/** 关闭新增弹窗；表单已填值时需确认“放弃修改” */
async function closeForm(page, isZh) {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const discard = page.locator('.ant-modal-confirm').getByRole('button', {
    name: isZh ? '放弃修改' : /Discard|Leave/,
  });
  if (await discard.first().isVisible().catch(() => false)) await discard.first().click();
  await page.waitForTimeout(400);
}

async function captureLanguage(browser, lang, demoUserId) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });
  const isZh = lang === 'zh-CN';
  const shots = [];

  const context = await browser.newContext({
    baseURL: BASE,
    viewport: DESKTOP,
    locale: lang,
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: true,
  });
  await context.addInitScript(([langKey, themeKey, value, columnKey, columnPrefs]) => {
    try {
      window.localStorage.setItem(langKey, value);
      window.localStorage.setItem(columnKey, JSON.stringify(columnPrefs));
      // 初始化脚本每次导航都会执行；仅首次写入浅色，避免覆盖后续显式设置的深色主题
      if (!window.localStorage.getItem(themeKey)) window.localStorage.setItem(themeKey, JSON.stringify({ mode: 'light' }));
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, THEME_KEY, lang, 'cube-columns:/admin/user', COLUMN_PREFS]);
  const page = await context.newPage();

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#username').waitFor({ timeout: 30000 });
  await settle(page, 900);
  shots.push(await shotLogin(page, dir));

  await login(page);
  await waitWorkbench(page);
  shots.push(await shot(page, dir, 'workbench'));

  await page.goto('/Admin/User');
  await page.locator('.ant-table').first().waitFor({ timeout: 30000 });
  await page
    .waitForFunction(() => document.querySelectorAll('.ant-table-tbody tr.ant-table-row').length >= 10, null, { timeout: 20000 })
    .catch(() => {});
  await layoutList(page);
  await settle(page, 500);
  shots.push(await shot(page, dir, 'list'));

  await page.getByRole('button', { name: /新增|New/ }).first().click();
  await page.locator('.ant-modal:visible').first().waitFor({ timeout: 15000 });
  await settle(page, 500);
  await fillDemoForm(page, isZh);
  await page.mouse.move(0, 0);
  await settle(page, 500);
  shots.push(await shot(page, dir, 'form'));
  await closeForm(page, isZh);

  await page.goto('/profile');
  await page.getByText(isZh ? '基础信息' : 'Basic info').first().waitFor({ timeout: 20000 });
  await settle(page, 900);
  // 资料表单较长，缩放到 82% 让用户卡与完整表单同屏（README 缩略图仍需整体轮廓）
  await page.evaluate(() => {
    document.body.style.zoom = '0.82';
  });
  await page.waitForTimeout(500);
  shots.push(await shot(page, dir, 'user-center'));
  await page.evaluate(() => {
    document.body.style.zoom = '';
  });

  // 用户导航：管理员查看指定用户上下文（UserNav + 用户摘要 + 页内 Tabs 并存）
  if (demoUserId) {
    await page.goto(`/Admin/User/Detail/${demoUserId}`);
    await page.getByTestId('user-nav').waitFor({ timeout: 20000 });
    await page
      .waitForFunction(() => {
        const name = document.querySelector('[data-testid="user-nav-target-name"]')?.textContent ?? '';
        return !!name && !name.startsWith('用户 #') && !name.startsWith('User #');
      }, null, { timeout: 15000 })
      .catch(() => {});
    await page.locator('.cube-user-detail-title').waitFor({ timeout: 20000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'user-nav'));
  }

  // AI 助手：列表页提问后有回答气泡
  await page.goto('/Admin/User');
  await page.locator('.ant-table').first().waitFor({ timeout: 30000 });
  const aiReady = await enableAi(page);
  if (aiReady) {
    await mockAi(page, lang);
    await page.reload();
    await page.locator('.ant-table').first().waitFor({ timeout: 30000 });
    await page.locator('.cube-ai-fab').waitFor({ timeout: 20000 });
    await page.locator('.cube-ai-fab').click();
    await page.locator('.cube-ai-panel').waitFor();
    await page.locator('.cube-ai-input input.ant-input').fill(isZh ? '分析当前用户数据' : 'Analyze the current user list');
    await page.locator('.cube-ai-input input.ant-input').press('Enter');
    await page
      .locator('.cube-ai-bubble.assistant')
      .filter({ hasText: isZh ? '用户数据概览' : 'User overview' })
      .waitFor({ timeout: 15000 });
    // 回答较短时无需滚动；保险起见回到顶部，保证提问气泡完整可见
    await page.locator('.cube-ai-body').evaluate((el) => {
      el.scrollTop = 0;
    });
    await settle(page, 800);
    shots.push(await shot(page, dir, 'ai-assistant'));
    await page.locator('.cube-ai-header-close').click();
    await page.waitForTimeout(300);
  } else {
    log('AISwitch 开启失败，跳过 AI 截图');
  }

  // 暗色主题：写入偏好后重载（运行时切换在无头浏览器下侧栏偶发不重绘）
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ mode: 'dark' })), THEME_KEY);
  await page.goto('/');
  await waitWorkbench(page);
  shots.push(await shot(page, dir, 'dark'));
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ mode: 'light' })), THEME_KEY);

  await context.close();

  const mobileContext = await browser.newContext({
    baseURL: BASE,
    viewport: MOBILE,
    locale: lang,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  await mobileContext.addInitScript(([langKey, themeKey, value]) => {
    try {
      window.localStorage.setItem(langKey, value);
      window.localStorage.setItem(themeKey, JSON.stringify({ mode: 'light' }));
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, THEME_KEY, lang]);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage);
  await waitWorkbench(mobilePage);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch(CHROMIUM_EXECUTABLE ? { executablePath: CHROMIUM_EXECUTABLE } : {});
  const all = [];
  let setupContext = null;
  let setupPage = null;
  let seededIds = [];
  try {
    setupContext = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true });
    setupPage = await setupContext.newPage();
    await login(setupPage);
    seededIds = await seed(setupPage);

    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang, seededIds[0])));
    }
  } finally {
    if (setupPage && seededIds.length) await cleanup(setupPage, seededIds);
    if (setupContext) await setupContext.close();
    await browser.close();
  }
  const total = all.reduce((sum, s) => sum + s.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})();
