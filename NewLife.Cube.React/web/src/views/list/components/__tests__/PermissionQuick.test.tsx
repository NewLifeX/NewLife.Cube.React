/**
 * PermissionDialog 整菜单快捷操作 + 受限模式（SPA-49r）
 *
 * **真实响应形状**（实测 GET /api/Admin/Role/PermissionTree）：
 * `{ code, data: { role, restricted: boolean, tree: [{ id, name, displayName, flags, granted, children }] } }`
 * 节点**没有 `owned`**，所以这里一律不塞该字段——否则会掩盖「受限时全禁用 / 点只读清空」的缺陷。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import PermissionDialog from '../PermissionDialog';
import type { PermissionNode } from '@/views/list/utils/permission';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('@/api', () => ({ api: { client: { get: mocks.get, post: mocks.post } } }));

/**
 * 真实形状的权限树：
 * - 11 号「用户」flags 齐全，已授权全部位；
 * - 12 号「角色」flags 只有 查看|修改，但 granted 里还有 8（系统管理员额外授予、租户管理员不该动）。
 */
function realTree(): PermissionNode[] {
  return [
    {
      id: 1,
      name: 'Admin',
      displayName: '系统管理',
      flags: [],
      granted: 4294967295,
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
          granted: 1 | 2 | 4 | 8,
        },
        {
          id: 12,
          name: 'Role',
          displayName: '角色',
          flags: [
            { value: 1, name: '查看' },
            { value: 4, name: '修改' },
          ],
          granted: 1 | 8,
        },
      ],
    },
  ];
}

/** 按真实信封 mock 权限树 */
function mockTree(restricted: boolean | string = false) {
  mocks.get.mockResolvedValue({ data: { code: 0, data: { role: { id: 9, name: '测试角色' }, restricted, tree: realTree() } } });
}

function renderDialog() {
  return render(
    <App>
      <PermissionDialog open roleId={9} roleName="测试角色" onClose={() => {}} />
    </App>,
  );
}

/** 点保存并取出提交的权限串 */
async function saveAndGetPermission(): Promise<string> {
  fireEvent.click(screen.getByText('保 存'));
  await waitFor(() => expect(mocks.post).toHaveBeenCalled());
  const calls = mocks.post.mock.calls;
  return (calls[calls.length - 1][1] as { permission: string }).permission;
}

beforeEach(() => {
  mocks.get.mockReset();
  mocks.post.mockReset();
  mocks.post.mockResolvedValue({ data: { success: true } });
});

describe('PermissionDialog 整菜单快捷操作（非受限）', () => {
  it('「全部权限」一次勾选整棵菜单', async () => {
    mockTree(false);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-grant-all'));
    expect(await saveAndGetPermission()).toBe('1#-1,11#-1,12#-1');
  });

  it('「只读权限」只勾查看位，「清空权限」清空全部', async () => {
    mockTree(false);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-grant-read'));
    expect(await saveAndGetPermission()).toBe('1#1,11#1,12#1');

    mocks.post.mockClear();
    fireEvent.click(screen.getByTestId('perm-clear'));
    expect(await saveAndGetPermission()).toBe('');
  });
});

describe('PermissionDialog 受限模式（restricted，真实形状无 owned）', () => {
  it('复选框不被禁用（旧缺陷：owned 缺失导致全灰）', async () => {
    mockTree(true);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());
    // 展开一级菜单后查看叶子复选框
    fireEvent.click(screen.getByText('系统管理').closest('tr')!.querySelector('.ant-table-row-expand-icon')!);
    const boxes = Array.from(document.querySelectorAll('input[type=checkbox]')) as HTMLInputElement[];
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every((box) => !box.disabled)).toBe(true);
    expect(screen.getByTestId('perm-restricted')).toBeInTheDocument();
  });

  it('「只读权限」不会清空角色：只把 flags 内的可写位降级，flags 外的位保留', async () => {
    mockTree(true);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-grant-read'));
    const permission = await saveAndGetPermission();
    const map = Object.fromEntries(permission.split(',').filter(Boolean).map((part) => part.split('#')));
    // 关键回归：绝不能是空串（旧缺陷）
    expect(permission).not.toBe('');
    // 11：查看|添加|修改|删除 → 查看；12：查看|8 → 查看|8（8 不在 flags 里，必须保留）；
    // 1 号菜单 flags 为空 → 原值 All 保持不变
    expect(map['11']).toBe('1');
    expect(map['12']).toBe('9');
    expect(map['1']).toBe('-1');
    // 12 之外的系统管理员位不会被顺手删掉
    expect(map['12']).not.toBe('1');
  });

  it('「全部权限」可用且只把 flags 内的位或进来，不清空任何菜单', async () => {
    mockTree(true);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    const all = screen.getByTestId('perm-grant-all');
    expect(all).not.toBeDisabled();
    fireEvent.click(all);
    const permission = await saveAndGetPermission();
    expect(permission).not.toBe('');
    const map = Object.fromEntries(permission.split(',').filter(Boolean).map((part) => part.split('#')));
    // 受限「全部」只能授予 flags 内的位：11 = 1|2|4|8 = 15（不是 All/-1）；12 = 1|4|8 = 13
    expect(map['11']).toBe('15');
    expect(map['12']).toBe('13');
    // 1 号菜单 flags 为空：保持原有 All，不被顺手清掉
    expect(map['1']).toBe('-1');
  });

  it('「清空权限」只剔除 flags 内的位，保留系统管理员授予的位', async () => {
    mockTree(true);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-clear'));
    const permission = await saveAndGetPermission();
    const map = Object.fromEntries(permission.split(',').filter(Boolean).map((part) => part.split('#')));
    // 11 的位全在 flags 内 → 清空；12 的 8 在 flags 外 → 保留
    expect(map['11']).toBeUndefined();
    expect(map['12']).toBe('8');
  });

  it('restricted="true"（字符串）同样识别为受限模式', async () => {
    mockTree('true');
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('perm-restricted')).toBeInTheDocument());
  });

  it('受限父级「无权限」只剔除 flags 内的位，保留越权位且不误删其它分支', async () => {
    mockTree(true);
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());
    // 展开一级菜单，点父级行的「无权限」（与角色工作区共用 applyQuickGrantToBranch）
    fireEvent.click(screen.getByText('系统管理').closest('tr')!.querySelector('.ant-table-row-expand-icon')!);
    const parentCell = screen.getByText('系统管理').closest('tr')!.querySelectorAll('td')[1];
    fireEvent.click(within(parentCell as HTMLElement).getByText('无权限'));
    const permission = await saveAndGetPermission();
    const map = Object.fromEntries(permission.split(',').filter(Boolean).map((part) => part.split('#')));
    // 11 的位全在 flags 内 → 清空；12 的 8 在 flags 外 → 保留；1 号 flags 为空 → 保留 All
    expect(map['11']).toBeUndefined();
    expect(map['12']).toBe('8');
    expect(map['1']).toBe('-1');
  });
});
