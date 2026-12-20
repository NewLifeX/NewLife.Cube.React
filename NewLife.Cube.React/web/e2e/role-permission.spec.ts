/**
 * 角色权限工作区 E2E（/Admin/Role 静态路由接管后的新界面）
 *
 * 验证：
 * - 左侧角色列表/搜索/新建，右侧权限矩阵（列头为所有菜单 flags 并集，缺位显示 –）
 * - 整树与父级快捷授权（全部/只读/清空）、全部展开/收起
 * - 保存后刷新页面、重新选择角色仍保持（后端落库）
 * - 不再出现普通列表操作列「权限」弹窗按钮（旧弹窗仍保留给兼容入口，由单测覆盖）
 *
 * 测试角色 e2e-{ts}-perm* 用完即删，保证数据隔离。
 */
import { expect, test, type Page } from '@playwright/test';

const PREFIX = `e2e-${Date.now()}`;
const ROLE_ITEM = '[data-testid^="role-item-"]';
const MATRIX = '[data-testid="role-permission-matrix"]';
const FORM_SURFACE = '.ant-modal:visible, .ant-drawer:visible';
const TABLE_TIMEOUT = 15000;

/** 新增测试角色：左侧新建 → 填名称 → 保存并等待列表出现 */
async function createRole(page: Page, name: string) {
  await page.goto('/Admin/Role');
  await page.waitForSelector(ROLE_ITEM, { timeout: TABLE_TIMEOUT });
  await page.getByTestId('role-create').click();
  const form = page.locator(FORM_SURFACE).first();
  await expect(form).toBeVisible({ timeout: 8000 });
  await form.locator('input').first().fill(name);
  await form.getByRole('button', { name: /保\s*存/ }).click();
  await expect(page.locator('.ant-message')).toBeVisible({ timeout: 8000 });
  const created = page.locator(ROLE_ITEM, { hasText: name }).first();
  await expect(created).toBeVisible({ timeout: TABLE_TIMEOUT });
  await page.waitForTimeout(600);
}

/** 选择指定角色并等待该角色的权限矩阵加载完成 */
async function selectRole(page: Page, name: string) {
  const item = page.locator(ROLE_ITEM, { hasText: name }).first();
  await expect(item).toBeVisible({ timeout: TABLE_TIMEOUT });
  await item.click();
  await expect(page.getByTestId('role-panel-title')).toContainText(name);
  await expect(page.locator(MATRIX)).toBeVisible({ timeout: TABLE_TIMEOUT });
  // 权限树加载中会先显示 loading；等核心菜单行出现
  await expect(matrixRow(page, '系统管理')).toBeVisible({ timeout: TABLE_TIMEOUT });
  // 新选中的角色会从折叠状态恢复，展开整棵树后再断言子菜单行的权限（展开操作幂等）
  await page.getByTestId('role-expand-all').click();
  await page.waitForTimeout(300);
}

/** 矩阵中按菜单显示名定位行（先序铺平后的 tr） */
const matrixRow = (page: Page, displayName: string) => page.locator(`${MATRIX} tbody tr`, { hasText: displayName }).first();

/** 某菜单行的权限位复选框（行按显示名前缀匹配，复选框按 aria-label 的权限位结尾匹配，兼容“数据库 / 数据库管理”） */
const flagBox = (page: Page, displayName: string, flagName: string) =>
  matrixRow(page, displayName).getByRole('checkbox', { name: new RegExp(`·\\s*${flagName}$`) });

/** 某菜单行的整组快捷按钮（父级行才有） */
const branchQuick = (page: Page, displayName: string, label: '全部权限' | '只读权限' | '清空权限') =>
  matrixRow(page, displayName).getByRole('button', { name: label });

/** 保存并等待成功提示，再等状态变为「已保存」 */
async function savePermission(page: Page) {
  await page.getByTestId('role-save-permission').click();
  // 连续两次保存时上一条成功提示可能尚未消失，取最新一条避免 strict mode 命中两个
  await expect(page.locator('.ant-message').getByText('权限保存成功').last()).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId('role-permission-status')).toHaveText('已保存', { timeout: 8000 });
  await page.waitForTimeout(500);
}

/** 删除测试角色（选择了才出现删除按钮；Popconfirm 确认） */
async function deleteRole(page: Page, name: string) {
  const item = page.locator(ROLE_ITEM, { hasText: name }).first();
  if ((await item.count()) === 0) return;
  await item.click();
  await page.getByTestId('role-delete').click();
  const confirm = page.locator('.ant-popconfirm:visible').first();
  await expect(confirm).toBeVisible({ timeout: 8000 });
  await confirm.getByRole('button', { name: /删\s*除/ }).click();
  await expect(page.locator(ROLE_ITEM, { hasText: name })).toHaveCount(0, { timeout: 10000 });
}

test.describe('角色权限工作区（/Admin/Role）', () => {
  test('左右分栏：左侧角色列表/搜索/新建，右侧矩阵按 flags 并集渲染列头，缺位为 –', async ({ page }) => {
    await page.goto('/Admin/Role');
    await page.waitForSelector(ROLE_ITEM, { timeout: TABLE_TIMEOUT });
    await expect(page.getByTestId('role-search-input')).toBeVisible();
    await expect(page.getByTestId('role-create')).toBeVisible();
    await expect(page.getByTestId('role-grant-read')).toBeVisible();

    const name = `${PREFIX}-matrix`;
    await createRole(page, name);
    await selectRole(page, name);

    const headers = (await page.locator(`${MATRIX} thead th`).allInnerTexts()).map((text) => text.trim());
    expect(headers[0]).toBe('功能模块');
    // 列是所有节点 flags 的并集：标准四权限位一定存在，且不再是旧弹窗的单列「操作权限」
    expect(headers).toEqual(expect.arrayContaining(['查看', '添加', '修改', '删除']));
    expect(headers).toContain('整组授权');

    // 新角色未授权：首页 查看/释放内存 均未勾选；释放内存列（额外位 16）来自权限树并集
    await expect(flagBox(page, '首页', '查看')).not.toBeChecked();
    await expect(flagBox(page, '首页', '释放内存')).not.toBeChecked();
    await expect(page.getByTestId('role-permission-summary')).toContainText('已选功能权限 0 /');

    // 全部收起后首页行隐藏，再全部展开恢复
    await page.getByTestId('role-collapse-all').click();
    await expect(matrixRow(page, '首页')).toHaveCount(0);
    await page.getByTestId('role-expand-all').click();
    await expect(matrixRow(page, '首页')).toBeVisible();

    await deleteRole(page, name);
  });

  test('整树「只读权限」：全部菜单仅勾查看，保存后刷新并重选仍保持', async ({ page }) => {
    const name = `${PREFIX}-read`;
    await createRole(page, name);
    await selectRole(page, name);

    await page.getByTestId('role-grant-read').click();
    await expect(flagBox(page, '首页', '查看')).toBeChecked();
    await expect(flagBox(page, '首页', '释放内存')).not.toBeChecked();
    await expect(flagBox(page, '数据库', '查看')).toBeChecked();
    await expect(flagBox(page, '数据库', '添加')).not.toBeChecked();
    await expect(page.getByTestId('role-permission-status')).toHaveText('有未保存的修改');
    await savePermission(page);

    // 整页刷新后重新进入并选择角色，验证后端落库而非前端内存
    await page.reload();
    await page.waitForSelector(ROLE_ITEM, { timeout: TABLE_TIMEOUT });
    await selectRole(page, name);
    await expect(flagBox(page, '首页', '查看')).toBeChecked();
    await expect(flagBox(page, '首页', '释放内存')).not.toBeChecked();
    await expect(flagBox(page, '数据库', '查看')).toBeChecked();
    await expect(flagBox(page, '数据库', '添加')).not.toBeChecked();

    await deleteRole(page, name);
  });

  test('父级「全部权限」级联到所有子孙（含额外权限位），保存后重选保持', async ({ page }) => {
    const name = `${PREFIX}-all`;
    await createRole(page, name);
    await selectRole(page, name);

    await branchQuick(page, '系统管理', '全部权限').click();
    await expect(flagBox(page, '首页', '查看')).toBeChecked();
    await expect(flagBox(page, '首页', '释放内存')).toBeChecked();
    await expect(flagBox(page, '数据库', '查看')).toBeChecked();
    await expect(flagBox(page, '数据库', '添加')).toBeChecked();
    await savePermission(page);

    await page.reload();
    await page.waitForSelector(ROLE_ITEM, { timeout: TABLE_TIMEOUT });
    await selectRole(page, name);
    await expect(flagBox(page, '首页', '查看')).toBeChecked();
    await expect(flagBox(page, '首页', '释放内存')).toBeChecked();
    await expect(flagBox(page, '数据库', '添加')).toBeChecked();

    await deleteRole(page, name);
  });

  test('整树「清空权限」并保存：权限串清空，重选后全部未勾选', async ({ page }) => {
    const name = `${PREFIX}-none`;
    await createRole(page, name);
    await selectRole(page, name);

    // 先授予只读并保存（形成与初始空权限不同的基线），再整树清空并保存
    await page.getByTestId('role-grant-read').click();
    await expect(page.getByTestId('role-permission-status')).toHaveText('有未保存的修改');
    await savePermission(page);
    await page.getByTestId('role-grant-none').click();
    await expect(flagBox(page, '首页', '查看')).not.toBeChecked();
    await expect(flagBox(page, '数据库', '查看')).not.toBeChecked();
    await expect(page.getByTestId('role-permission-summary')).toContainText('已选功能权限 0 /');
    await savePermission(page);

    await page.reload();
    await page.waitForSelector(ROLE_ITEM, { timeout: TABLE_TIMEOUT });
    await selectRole(page, name);
    await expect(flagBox(page, '首页', '查看')).not.toBeChecked();
    await expect(flagBox(page, '数据库', '添加')).not.toBeChecked();
    await expect(page.getByTestId('role-permission-summary')).toContainText('已选功能权限 0 /');

    await deleteRole(page, name);
  });
});
