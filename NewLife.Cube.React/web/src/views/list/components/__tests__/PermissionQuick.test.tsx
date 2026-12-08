/**
 * PermissionDialog 整菜单快捷操作 + 受限模式（SPA-49r）
 *
 * 覆盖：三个快捷按钮一次勾选整棵菜单、受限模式提示与禁用、受限时提交串只含自有位。
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from 'antd';
import PermissionDialog from '../PermissionDialog';
import type { PermissionNode } from '@/views/list/utils/permission';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('@/api', () => ({ api: { client: { get: mocks.get, post: mocks.post } } }));

/** 单级菜单 + 两个叶子，便于断言整菜单快捷结果 */
const TREE: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    children: [
      {
        id: 11,
        name: 'User',
        displayName: '用户',
        flags: [
          { value: 1, name: '查看' },
          { value: 2, name: '添加' },
        ],
        owned: 1 | 2,
      },
      {
        id: 12,
        name: 'Role',
        displayName: '角色',
        flags: [{ value: 1, name: '查看' }],
        owned: 1,
      },
    ],
  },
];

function renderDialog() {
  return render(
    <App>
      <PermissionDialog open roleId={9} roleName="测试角色" onClose={() => {}} />
    </App>,
  );
}

describe('PermissionDialog 整菜单快捷操作', () => {
  it('「全部权限」一次勾选整棵菜单', async () => {
    mocks.get.mockResolvedValue({ data: { data: { tree: TREE, restricted: false } } });
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-grant-all'));
    fireEvent.click(screen.getByText('保 存'));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    const payload = mocks.post.mock.calls[0][1] as { permission: string };
    expect(payload.permission).toBe('1#-1,11#-1,12#-1');
  });

  it('「只读权限」只勾查看位，「清空权限」清空全部', async () => {
    mocks.get.mockResolvedValue({ data: { data: { tree: TREE, restricted: false } } });
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderDialog();
    await waitFor(() => expect(screen.getByText('系统管理')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('perm-grant-read'));
    fireEvent.click(screen.getByText('保 存'));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    expect((mocks.post.mock.calls[0][1] as { permission: string }).permission).toBe('1#1,11#1,12#1');

    mocks.post.mockClear();
    fireEvent.click(screen.getByTestId('perm-clear'));
    fireEvent.click(screen.getByText('保 存'));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    expect((mocks.post.mock.calls[0][1] as { permission: string }).permission).toBe('');
  });

  it('restricted=true：展示说明、禁用「全部权限」，保存串只含自有位', async () => {
    mocks.get.mockResolvedValue({ data: { data: { tree: TREE, restricted: true } } });
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderDialog();
    await waitFor(() => expect(screen.getByTestId('perm-restricted')).toBeInTheDocument());

    const all = screen.getByTestId('perm-grant-all');
    expect(all).toBeDisabled();

    fireEvent.click(screen.getByTestId('perm-grant-read'));
    fireEvent.click(screen.getByText('保 存'));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    const payload = mocks.post.mock.calls[0][1] as { permission: string };
    // 受限：只授予自有位，11=1(查看)、12=1(查看)
    expect(payload.permission).toBe('11#1,12#1');
  });
});
