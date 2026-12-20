/**
 * useRoleWorkspace 状态编排单测：
 * 加载与版本竞态、草稿/恢复/脏判定、折叠、受限合并（复用 permission.ts）、
 * 保存成功/失败重试/防重复、保存中继续编辑、只读保护。
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PermissionNode } from '@/views/list/utils/permission';
import { useRoleWorkspace, type RoleWorkspaceNotify } from '../useRoleWorkspace';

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
        // 8 不在 flags 内：模拟受限模式下系统管理员额外授予的位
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

interface ViewProps {
  roleId: number | null;
  canEdit?: boolean;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(
  initialProps: ViewProps = { roleId: 1, canEdit: true },
  overrides: {
    fetchTree?: ReturnType<typeof vi.fn>;
    savePermission?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const fetchTree =
    overrides.fetchTree ?? vi.fn().mockResolvedValue({ tree: TREE, restricted: false });
  const savePermission = overrides.savePermission ?? vi.fn().mockResolvedValue(undefined);
  const notify: RoleWorkspaceNotify = { success: vi.fn(), error: vi.fn() };
  const onSaved = vi.fn();
  const view = renderHook(
    (props: ViewProps) =>
      useRoleWorkspace({
        roleId: props.roleId,
        canEdit: props.canEdit ?? true,
        fetchTree: fetchTree as never,
        savePermission: savePermission as never,
        notify,
        onSaved,
      }),
    { initialProps },
  );
  return { ...view, fetchTree, savePermission, notify, onSaved };
}

async function waitReady(view: ReturnType<typeof setup>) {
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  expect(view.result.current.loadError).toBe(false);
  expect(view.result.current.matrix.rows).toHaveLength(5);
}

describe('useRoleWorkspace 加载与草稿', () => {
  it('加载成功后建立初始快照与草稿：未修改为干净，计数按矩阵实际权限位统计', async () => {
    const view = setup();
    await waitReady(view);

    expect(view.fetchTree).toHaveBeenCalledWith(1);
    expect(view.result.current.dirty).toBe(false);
    expect(view.result.current.totalFlags).toBe(10);
    expect(view.result.current.grantedCount).toBe(4);
    expect(view.result.current.isChecked(11, 1)).toBe(true);
    expect(view.result.current.isChecked(11, 4)).toBe(false);
    expect(view.result.current.restricted).toBe(false);
    // 12 号节点 granted 里有 8，但自身不提供该位，矩阵里仍不可见
    expect(view.result.current.matrix.rows.find((row) => row.id === 12)?.flagNames[8]).toBeUndefined();
  });

  it('切换权限位变脏；恢复草稿回到初始快照；恢复不触发保存', async () => {
    const view = setup();
    await waitReady(view);

    act(() => view.result.current.toggleFlag(11, 4, true));
    expect(view.result.current.dirty).toBe(true);
    expect(view.result.current.grantedCount).toBe(5);
    expect(view.result.current.isChecked(11, 4)).toBe(true);

    act(() => view.result.current.restoreDraft());
    expect(view.result.current.dirty).toBe(false);
    expect(view.result.current.grantedCount).toBe(4);
    expect(view.result.current.isChecked(11, 4)).toBe(false);
    expect(view.savePermission).not.toHaveBeenCalled();
  });

  it('整树快捷全部/只读/清空与折叠：全部展开收起只影响可见行', async () => {
    const view = setup();
    await waitReady(view);

    act(() => view.result.current.grantAll('all'));
    expect(view.result.current.dirty).toBe(true);
    expect(view.result.current.grantedCount).toBe(10);

    act(() => view.result.current.grantAll('readonly'));
    expect(view.result.current.grantedCount).toBe(4);
    expect(view.result.current.isChecked(11, 1)).toBe(true);
    expect(view.result.current.isChecked(11, 2)).toBe(false);

    act(() => view.result.current.grantAll('none'));
    expect(view.result.current.grantedCount).toBe(0);
    expect(view.result.current.isChecked(12, 1)).toBe(false);

    act(() => view.result.current.restoreDraft());
    expect(view.result.current.dirty).toBe(false);

    act(() => view.result.current.collapseAll());
    expect([...view.result.current.collapsedIds].sort((a, b) => a - b)).toEqual([1, 12]);
    expect(view.result.current.visibleRows.map((row) => row.id)).toEqual([1, 2]);

    act(() => view.result.current.expandAll());
    expect(view.result.current.visibleRows).toHaveLength(5);

    act(() => view.result.current.toggleCollapse(1));
    expect(view.result.current.visibleRows.map((row) => row.id)).toEqual([1, 2]);
    act(() => view.result.current.toggleCollapse(1));
    expect(view.result.current.visibleRows).toHaveLength(5);
  });

  it('加载失败清空矩阵并给出错误；重试成功后恢复矩阵', async () => {
    const fetchTree = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ tree: TREE, restricted: false });
    const view = setup(undefined, { fetchTree });

    await waitFor(() => expect(view.result.current.loading).toBe(false));
    expect(view.result.current.loadError).toBe(true);
    expect(view.result.current.matrix.rows).toEqual([]);
    expect(view.result.current.loading).toBe(false);
    expect(view.notify.error).toHaveBeenCalledWith('加载权限树失败');

    act(() => view.result.current.retryTree());
    await waitReady(view);
    expect(fetchTree).toHaveBeenCalledTimes(2);
    expect(view.result.current.loadError).toBe(false);
  });

  it('A→B 切换：先清空旧树；A 的慢响应晚到不会覆盖 B', async () => {
    const first = deferred<{ tree: PermissionNode[]; restricted?: unknown }>();
    const second = deferred<{ tree: PermissionNode[]; restricted?: unknown }>();
    const fetchTree = vi.fn((roleId: number) => (roleId === 1 ? first.promise : second.promise));
    const view = setup({ roleId: 1, canEdit: true }, { fetchTree });

    // A 尚未返回时切到 B：矩阵立即清空
    view.rerender({ roleId: 2, canEdit: true });
    expect(view.result.current.matrix.rows).toEqual([]);
    expect(view.result.current.loading).toBe(true);
    expect(view.result.current.dirty).toBe(false);

    const otherTree: PermissionNode[] = [
      {
        id: 7,
        name: 'Other',
        displayName: '其他角色菜单',
        flags: [{ value: 1, name: '查看' }],
        granted: 1,
      },
    ];
    await act(async () => {
      second.resolve({ tree: otherTree, restricted: false });
      await second.promise;
    });
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    expect(view.result.current.matrix.rows.map((row) => row.id)).toEqual([7]);

    // 旧角色 A 的响应现在才回来：必须被版本号丢弃
    await act(async () => {
      first.resolve({ tree: TREE, restricted: false });
      await first.promise;
    });
    expect(view.result.current.matrix.rows.map((row) => row.id)).toEqual([7]);
    expect(view.result.current.grantedCount).toBe(1);
    expect(view.result.current.dirty).toBe(false);
  });
});

describe('useRoleWorkspace 保存语义', () => {
  it('无修改不发保存；修改后保存成功：提交 id 升序权限串、基线更新为草稿、清脏并通知刷新', async () => {
    const view = setup();
    await waitReady(view);

    await act(async () => {
      expect(await view.result.current.save()).toBe(false);
    });
    expect(view.savePermission).not.toHaveBeenCalled();

    act(() => view.result.current.toggleFlag(11, 4, true));
    let ok = false;
    await act(async () => {
      ok = await view.result.current.save();
    });
    expect(ok).toBe(true);
    expect(view.savePermission).toHaveBeenCalledTimes(1);
    expect(view.savePermission).toHaveBeenCalledWith(1, '1#-1,11#7,12#9,121#16');
    expect(view.result.current.dirty).toBe(false);
    expect(view.result.current.saving).toBe(false);
    expect(view.result.current.saveError).toBeNull();
    expect(view.notify.success).toHaveBeenCalledWith('权限保存成功');
    expect(view.onSaved).toHaveBeenCalledWith(1);

    // 成功后再保存不重复提交
    await act(async () => {
      expect(await view.result.current.save()).toBe(false);
    });
    expect(view.savePermission).toHaveBeenCalledTimes(1);
  });

  it('保存失败保留草稿与脏状态并显示错误；再次保存可重试成功', async () => {
    const savePermission = vi
      .fn()
      .mockRejectedValueOnce(new Error('服务器繁忙'))
      .mockResolvedValueOnce(undefined);
    const view = setup(undefined, { savePermission });
    await waitReady(view);

    act(() => view.result.current.toggleFlag(11, 4, true));
    let ok = true;
    await act(async () => {
      ok = await view.result.current.save();
    });
    expect(ok).toBe(false);
    expect(view.result.current.dirty).toBe(true);
    expect(view.result.current.isChecked(11, 4)).toBe(true);
    expect(view.result.current.saving).toBe(false);
    expect(view.result.current.saveError).toBe('服务器繁忙');
    expect(view.notify.error).toHaveBeenCalledWith('权限保存失败');
    expect(view.onSaved).not.toHaveBeenCalled();

    await act(async () => {
      ok = await view.result.current.save();
    });
    expect(ok).toBe(true);
    expect(view.result.current.dirty).toBe(false);
    expect(view.result.current.saveError).toBeNull();
    expect(savePermission).toHaveBeenCalledTimes(2);
    expect(savePermission.mock.calls[1]).toEqual([1, '1#-1,11#7,12#9,121#16']);
    expect(view.onSaved).toHaveBeenCalledWith(1);
  });

  it('保存请求在途时重复点击被忽略；保存途中继续勾选仍保持未保存', async () => {
    const pending = deferred<void>();
    const savePermission = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(undefined);
    const view = setup(undefined, { savePermission });
    await waitReady(view);

    act(() => view.result.current.toggleFlag(11, 4, true));

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = view.result.current.save();
      second = view.result.current.save();
    });
    await expect(second).resolves.toBe(false);
    expect(view.result.current.saving).toBe(true);
    expect(savePermission).toHaveBeenCalledTimes(1);

    // 保存请求尚未返回时继续修改草稿
    act(() => view.result.current.toggleFlag(121, 1, true));

    await act(async () => {
      pending.resolve();
      await first;
    });
    expect(view.result.current.saving).toBe(false);
    // 基线是「本次提交的快照」，之后的勾选仍为脏
    expect(view.result.current.dirty).toBe(true);
    expect(view.result.current.isChecked(121, 1)).toBe(true);

    await act(async () => {
      expect(await view.result.current.save()).toBe(true);
    });
    expect(savePermission).toHaveBeenCalledTimes(2);
    expect(savePermission.mock.calls[1]).toEqual([1, '1#-1,11#7,12#9,121#17']);
    expect(view.result.current.dirty).toBe(false);
  });
});

describe('useRoleWorkspace 受限与只读', () => {
  it('受限模式（restricted="true" 字符串）整树只读：只降级自有位，越权位保留后保存', async () => {
    const fetchTree = vi.fn().mockResolvedValue({ tree: TREE, restricted: 'true' });
    const view = setup(undefined, { fetchTree });
    await waitReady(view);

    expect(view.result.current.restricted).toBe(true);
    // 受限模式下可授予集合就是后端预过滤后的 flags，不再把复选框按位禁用
    expect(view.result.current.isFlagDisabled(4)).toBe(false);

    act(() => view.result.current.grantAll('readonly'));
    expect(view.result.current.grantedCount).toBe(4);

    await act(async () => {
      expect(await view.result.current.save()).toBe(true);
    });
    // 12 的 8（越权位）保留；1 号菜单 flags 为空保持 All
    expect(view.savePermission).toHaveBeenCalledWith(1, '1#-1,2#1,11#1,12#9,121#1');
    expect(view.result.current.isChecked(12, 1)).toBe(true);
    expect(view.result.current.isChecked(12, 4)).toBe(false);
  });

  it('受限模式父级清空只剔除子树内 flags 位，保留越权位与兄弟分支', async () => {
    const fetchTree = vi.fn().mockResolvedValue({ tree: TREE, restricted: true });
    const view = setup(undefined, { fetchTree });
    await waitReady(view);

    act(() => view.result.current.grantBranch(12, 'none'));
    expect(view.result.current.isChecked(12, 1)).toBe(false);
    expect(view.result.current.isChecked(12, 4)).toBe(false);
    expect(view.result.current.isChecked(121, 1)).toBe(false);
    expect(view.result.current.isChecked(121, 16)).toBe(false);
    expect(view.result.current.isChecked(11, 1)).toBe(true);
    expect(view.result.current.dirty).toBe(true);

    await act(async () => {
      expect(await view.result.current.save()).toBe(true);
    });
    // 12 的越权位 8 保留；11 与 1 不动
    expect(view.savePermission).toHaveBeenCalledWith(1, '1#-1,11#3,12#8');
  });

  it('canEdit=false：权限位、快捷与恢复都不生效，不能保存；保存按钮由界面隐藏', async () => {
    const view = setup({ roleId: 1, canEdit: false });
    await waitReady(view);

    expect(view.result.current.canEdit).toBe(false);
    expect(view.result.current.canModify).toBe(false);
    expect(view.result.current.isFlagDisabled(1)).toBe(true);

    act(() => {
      view.result.current.toggleFlag(11, 4, true);
      view.result.current.grantAll('all');
      view.result.current.grantBranch(12, 'readonly');
      view.result.current.restoreDraft();
    });
    expect(view.result.current.dirty).toBe(false);
    expect(view.result.current.grantedCount).toBe(4);

    let ok = true;
    await act(async () => {
      ok = await view.result.current.save();
    });
    expect(ok).toBe(false);
    expect(view.savePermission).not.toHaveBeenCalled();
  });
});
