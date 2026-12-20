/**
 * RolePage 界面契约单测（mock 页面 store 与权限接口，不访问真实后端）：
 * - 左角色列表自动选中首项，右侧按 flags 并集渲染列头；节点未提供的权限位显示 – 而非复选框
 * - 数据范围只读 radiogroup：优先后端 dataSource 标签，缺档用本地词条，当前档 aria-current
 * - 受限模式提示存在且复选框仍可勾选（真实无 owned 形状）；父级清空只剔除 flags 位并保留越权位
 * - 只读页不出现保存/恢复按钮，权限位禁用
 * - 切换角色有脏草稿时弹未保存确认：取消保留、确认放弃才切换
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import type { PermissionNode } from '@/views/list/utils/permission';

const mocks = vi.hoisted(() => {
  const pageState: Record<string, unknown> = {};
  return {
    pageState,
    // 与真实 usePageStore 一样按实体缓存：store 函数引用必须稳定，否则 RolePage 的 bootstrap 会反复重建
    store: Object.assign(
      (selector: (state: Record<string, unknown>) => unknown) => selector(pageState),
      { getState: () => pageState },
    ),
    get: vi.fn(),
    post: vi.fn(),
    dataSource: { '0': '后端-全部', '3': '后端-仅本人' } as Record<string, string>,
  };
});

const TREE: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    flags: [],
    granted: 0xffffffff,
    children: [
      {
        id: 11,
        name: 'User',
        displayName: '用户',
        flags: [
          { value: 1, name: '查看' },
          { value: 2, name: '添加' },
          { value: 4, name: '修改' },
          { value: 8, name: '删除' },
        ],
        granted: 1 | 2,
      },
      {
        id: 12,
        name: 'App',
        displayName: '应用',
        flags: [
          { value: 1, name: '查看' },
          { value: 4, name: '修改' },
        ],
        // 8 不在 flags 内：受限模式必须保留的越权位
        granted: 1 | 8,
        children: [
          {
            id: 121,
            name: 'AppLog',
            displayName: '应用日志',
            flags: [
              { value: 1, name: '查看' },
              { value: 16, name: '审批' },
            ],
            granted: 16,
          },
        ],
      },
    ],
  },
  {
    id: 2,
    name: 'Report',
    displayName: '报表',
    flags: [
      { value: 1, name: '查看' },
      { value: 32, name: '导出' },
    ],
    granted: 0,
  },
];

const ROLE_7 = {
  id: 7,
  name: '审计员',
  remark: '只读审计',
  isSystem: false,
  enable: true,
  type: 2,
  dataScope: 3,
  permission: '1#3,2#8',
};
const ROLE_8 = {
  id: 8,
  name: '系统角色',
  remark: '',
  isSystem: true,
  enable: true,
  type: 3,
  dataScope: 0,
  permission: '',
};

vi.mock('@/hooks/usePageStore', () => ({
  usePageStore: () => mocks.store,
}));

vi.mock('@/api', () => ({
  api: {
    client: { get: mocks.get, post: mocks.post },
    page: { getDetail: vi.fn().mockResolvedValue({ data: {} }) },
  },
}));

vi.mock('@/hooks/useUnsavedChanges', () => ({ useUnsavedChanges: vi.fn() }));
vi.mock('@/views/form/FormDialog', () => ({ default: () => null }));
vi.mock('@/views/form/DetailDialog', () => ({ default: () => null }));

import RolePage from '../RolePage';

function resetPageState(overrides: Record<string, unknown> = {}) {
  Object.assign(mocks.pageState, {
    tableData: [ROLE_7, ROLE_8],
    loading: false,
    formLoading: false,
    pagination: { pageIndex: 1, pageSize: 50, totalCount: 2 },
    pageSetting: { isReadOnly: false, menuId: 1 },
    searchFields: [
      {
        field: {
          name: 'DataScope',
          displayName: '数据范围',
          dataSource: mocks.dataSource,
        },
      },
    ],
    addFields: [{ field: { name: 'Name', displayName: '名称', typeName: 'String' } }],
    editFields: [{ field: { name: 'Name', displayName: '名称', typeName: 'String' } }],
    detailFields: [{ field: { name: 'Name', displayName: '名称', typeName: 'String' } }],
    pkField: 'id',
    canAdd: true,
    canEdit: true,
    canDelete: true,
    loadFields: vi.fn().mockResolvedValue(undefined),
    loadData: vi.fn().mockResolvedValue(undefined),
    setPagination: vi.fn(),
    add: vi.fn().mockResolvedValue({ data: { id: 9 } }),
    update: vi.fn().mockResolvedValue({}),
    remove: vi.fn().mockResolvedValue({}),
    ...overrides,
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/Admin/Role']}>
      <App>
        <RolePage />
      </App>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.get.mockResolvedValue({
    data: { code: 0, data: { restricted: false, tree: TREE } },
  });
  mocks.post.mockResolvedValue({ data: { code: 0, data: { success: true } } });
  resetPageState();
});

describe('RolePage 权限矩阵界面', () => {
  it('自动选中首个角色；列头是 flags 并集；节点缺某权限位时显示 – 而不是复选框；数据范围只读展示', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('role-panel-title')).toHaveTextContent('审计员'));
    await waitFor(() => expect(screen.getByTestId('role-permission-matrix')).toBeInTheDocument());
    // 元数据就绪后权限才可编辑（可编辑时才有整组授权列）
    await waitFor(() => expect(screen.getByTestId('role-branch-none-12')).toBeInTheDocument());
    expect(mocks.get).toHaveBeenCalledWith('/Admin/Role/PermissionTree', { params: { roleId: 7 } });

    const matrix = screen.getByTestId('role-permission-matrix');
    const headers = Array.from(matrix.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['功能模块', '查看', '添加', '修改', '删除', '审批', '导出', '整组授权']);
    // 全部行默认展开
    expect(screen.getAllByTestId(/^role-matrix-row-/)).toHaveLength(5);
    expect(screen.getByText('应用日志')).toBeInTheDocument();

    // 12 号「应用」只提供 查看/修改：添加(2) 与 删除(8) 无复选框，显示 –
    const appRow = screen.getByTestId('role-matrix-row-12');
    expect(within(appRow).queryByTestId('role-flag-12-2')).toBeNull();
    expect(within(appRow).queryByTestId('role-flag-12-8')).toBeNull();
    // 应用缺 添加/删除/审批/导出 四个权限位
    expect(within(appRow).getAllByText('–')).toHaveLength(4);
    const appView = within(appRow).getByTestId('role-flag-12-1') as HTMLInputElement;
    const appUpdate = within(appRow).getByTestId('role-flag-12-4') as HTMLInputElement;
    expect(appView.checked).toBe(true);
    expect(appUpdate.checked).toBe(false);
    // 额外权限位 32 来自「报表」，列头名称取首次出现
    expect(within(screen.getByTestId('role-matrix-row-2')).getByTestId('role-flag-2-32')).toBeInTheDocument();

    // 已选计数：初始 granted 在 flags 内共置位 4 个，总可勾选 10 个
    expect(screen.getByTestId('role-permission-summary')).toHaveTextContent('已选功能权限 4 / 10');

    // 数据范围：0/3 用后端标签，1/2/4 回退本地词条；当前 3 高亮 aria-current
    const scope = screen.getByTestId('role-data-scope');
    expect(within(scope).getByRole('radiogroup')).toHaveAttribute('aria-label', '数据范围');
    expect(within(scope).getByTestId('role-scope-0')).toHaveTextContent('后端-全部');
    expect(within(scope).getByTestId('role-scope-1')).toHaveTextContent('本部门及以下');
    expect(within(scope).getByTestId('role-scope-3')).toHaveTextContent('后端-仅本人');
    expect(within(scope).getByTestId('role-scope-4')).toHaveTextContent('自定义');
    expect(within(scope).getByTestId('role-scope-3')).toHaveAttribute('aria-current', 'true');
    expect(within(scope).getByTestId('role-scope-3')).toHaveAttribute('aria-checked', 'true');
    expect(within(scope).getByTestId('role-scope-1')).not.toHaveAttribute('aria-current');
    expect(within(scope).getByTestId('role-scope-1')).toHaveAttribute('aria-disabled', 'true');
    expect(within(scope).getByText(/由「编辑角色」表单维护/)).toBeInTheDocument();
  });

  it('只读页：不出现保存/恢复按钮，权限位禁用，树形展开仍可查看', async () => {
    resetPageState({
      pageSetting: { isReadOnly: true },
      canAdd: false,
      canEdit: false,
      canDelete: false,
    });
    renderPage();

    await waitFor(() => expect(screen.getByTestId('role-permission-matrix')).toBeInTheDocument());
    expect(screen.queryByTestId('role-save-permission')).toBeNull();
    expect(screen.queryByTestId('role-restore')).toBeNull();
    expect(screen.queryByTestId('role-grant-all')).toBeNull();
    expect(screen.queryByTestId('role-create')).toBeNull();
    expect(screen.getByTestId('role-permission-status')).toHaveTextContent('当前账号只有查看权限');

    const boxes = Array.from(
      screen.getByTestId('role-permission-matrix').querySelectorAll('input[type="checkbox"]'),
    ) as HTMLInputElement[];
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every((box) => box.disabled)).toBe(true);
    // 折叠按钮仍可使用
    fireEvent.click(screen.getByTestId('role-toggle-1'));
    await waitFor(() => expect(screen.queryByTestId('role-matrix-row-11')).toBeNull());
  });

  it('受限模式：提示存在、复选框不被禁用；父级清空保留越权位并提交受限合并后的权限串', async () => {
    mocks.get.mockResolvedValue({
      data: { code: 0, data: { restricted: true, tree: TREE } },
    });
    renderPage();

    await waitFor(() => expect(screen.getByTestId('role-permission-matrix')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('role-branch-none-12')).toBeInTheDocument());
    expect(screen.getByTestId('role-restricted')).toHaveTextContent('受限模式');
    const checkbox = screen.getByTestId('role-flag-11-4') as HTMLInputElement;
    expect(checkbox.disabled).toBe(false);

    fireEvent.click(screen.getByTestId('role-branch-none-12'));
    await waitFor(() => expect(screen.getByTestId('role-permission-status')).toHaveTextContent('有未保存的修改'));
    expect((screen.getByTestId('role-flag-12-1') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId('role-flag-12-4') as HTMLInputElement).checked).toBe(false);
    // 兄弟分支 11 的查看/添加保持不变
    expect((screen.getByTestId('role-flag-11-1') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('role-flag-11-2') as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByTestId('role-save-permission'));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/Admin/Role/SavePermission', {
        roleId: 7,
        permission: '1#-1,11#3,12#8',
      }),
    );
    await waitFor(() => expect(screen.getByTestId('role-permission-status')).toHaveTextContent('已保存'));
  });

  it('切换角色有未保存草稿时先确认：取消保留当前角色与草稿，确认放弃后才切换', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByTestId('role-permission-matrix')).toBeInTheDocument());
    await waitFor(() =>
      expect((screen.getByTestId('role-flag-11-4') as HTMLInputElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByTestId('role-flag-11-4'));
    await waitFor(() => expect(screen.getByTestId('role-permission-status')).toHaveTextContent('有未保存的修改'));
    expect((screen.getByTestId('role-flag-11-4') as HTMLInputElement).checked).toBe(true);

    // 点击第二个角色 → 弹未保存确认；选择继续编辑
    fireEvent.click(screen.getByTestId('role-item-8'));
    const cancel = await screen.findByRole('button', { name: '继续编辑' });
    fireEvent.click(cancel);
    // 取消后保持当前角色与草稿，且没有发起新角色的权限树请求
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByTestId('role-panel-title')).toHaveTextContent('审计员');
    expect(screen.getByTestId('role-item-7')).toHaveAttribute('aria-selected', 'true');
    expect((screen.getByTestId('role-flag-11-4') as HTMLInputElement).checked).toBe(true);
    expect(mocks.get).toHaveBeenCalledTimes(1);

    // 再次切换 → 放弃修改 → 载入 8 号角色，草稿清空
    fireEvent.click(screen.getByTestId('role-item-8'));
    const discardButtons = await screen.findAllByRole('button', { name: '放弃修改' });
    fireEvent.click(discardButtons[discardButtons.length - 1]);
    await waitFor(() => expect(screen.getByTestId('role-panel-title')).toHaveTextContent('系统角色'));
    await waitFor(() =>
      expect(mocks.get).toHaveBeenLastCalledWith('/Admin/Role/PermissionTree', { params: { roleId: 8 } }),
    );
    await waitFor(() => expect(screen.getByTestId('role-permission-status')).toHaveTextContent('已保存'));
    expect(screen.getByTestId('role-item-8')).toHaveAttribute('aria-selected', 'true');
  });
});
