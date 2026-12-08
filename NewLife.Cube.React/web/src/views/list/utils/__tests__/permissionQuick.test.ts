/**
 * 权限整菜单快捷操作纯逻辑（SPA-49r）
 *
 * ⚠️ 测试数据刻意**不含 `owned`**：实测 `GET /api/Admin/Role/PermissionTree` 的节点只有
 * `id/name/displayName/flags/granted/children`，`restricted` 是 JSON 布尔。
 * 早期用例给节点塞了 owned，掩盖了「受限时全部禁用 / 点只读清空整角色」的真实缺陷。
 */
import { describe, expect, it } from 'vitest';
import {
  PERMISSION_ALL,
  PERMISSION_READ,
  applyRestrictedGrant,
  buildQuickGranted,
  collectSubtreeIds,
  editableFlags,
  flattenPermissionTree,
  isRestrictedFlag,
  serializePermissions,
  type PermissionNode,
} from '../permission';

/** 两级权限树（真实形状：没有 owned） */
const TREE: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    flags: [],
    granted: PERMISSION_ALL,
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
        granted: PERMISSION_ALL,
      },
      {
        id: 12,
        name: 'Role',
        displayName: '角色',
        flags: [
          { value: 1, name: '查看' },
          { value: 4, name: '修改' },
        ],
        // 8 不在 flags 里：模拟系统管理员额外授予、租户管理员不该动的位
        granted: PERMISSION_READ | 8,
      },
    ],
  },
];

describe('受限模式判定（SPA-49r）', () => {
  it('restricted 兼容布尔 / 字符串 / 数字', () => {
    expect(isRestrictedFlag(true)).toBe(true);
    expect(isRestrictedFlag('true')).toBe(true);
    expect(isRestrictedFlag(1)).toBe(true);
    expect(isRestrictedFlag('1')).toBe(true);
    expect(isRestrictedFlag(false)).toBe(false);
    expect(isRestrictedFlag(undefined)).toBe(false);
    expect(isRestrictedFlag('false')).toBe(false);
  });
});

describe('权限树快捷操作（SPA-49r）', () => {
  it('平铺整棵树，包含所有子孙菜单', () => {
    expect(flattenPermissionTree(TREE).map((n) => n.id)).toEqual([1, 11, 12]);
    expect(collectSubtreeIds(TREE, 1)).toEqual([1, 11, 12]);
  });

  it('可授予集合 = flags（不依赖 owned，受限时不会变成空集）', () => {
    const user = flattenPermissionTree(TREE).find((n) => n.id === 11)!;
    expect(editableFlags(user, true)).toEqual([1, 2, 4, 8]);
    expect(editableFlags(user, false)).toEqual([1, 2, 4, 8]);
  });

  it('非受限：全部=All、只读=1、清空=不写入', () => {
    expect(buildQuickGranted(TREE, 1, 'all')).toEqual({ 1: PERMISSION_ALL, 11: PERMISSION_ALL, 12: PERMISSION_ALL });
    expect(buildQuickGranted(TREE, 1, 'readonly')).toEqual({ 1: 1, 11: 1, 12: 1 });
    expect(buildQuickGranted(TREE, 1, 'none')).toEqual({});
  });

  it('受限：全部以现有授权为基线，只把 flags 内的位或进来', () => {
    expect(buildQuickGranted(TREE, 1, 'all', true, { 1: PERMISSION_ALL, 11: 0, 12: PERMISSION_READ | 8 })).toEqual({
      1: PERMISSION_ALL,
      11: 1 | 2 | 4 | 8,
      12: 1 | 4 | 8,
    });
  });

  it('受限：只读只降级 flags 内的可写位，flags 外的位原样保留', () => {
    // 16 不在任何 flags 里（系统管理员额外授予）
    expect(buildQuickGranted(TREE, 1, 'readonly', true, { 1: 0, 11: 1 | 2 | 4 | 8 | 16, 12: 1 | 8 })).toEqual({
      // 1 号菜单 flags 为空：没有可降级的位，结果显式为 0，由调用方决定保持原值
      1: 0,
      11: 1 | 16,
      12: 1 | 8,
    });
  });

  it('受限：清空只剔除 flags 内的位，绝不返回空对象', () => {
    expect(buildQuickGranted(TREE, 1, 'none', true, { 1: 0, 11: 1 | 2 | 16, 12: 1 | 8 })).toEqual({ 11: 16, 12: 8 });
  });

  it('applyRestrictedGrant：菜单没有查看位时「只读」不改动当前值', () => {
    const noRead: PermissionNode = { id: 20, name: 'X', displayName: 'X', flags: [{ value: 2, name: '添加' }], granted: 0 };
    expect(applyRestrictedGrant(noRead, 2 | 16, 'readonly')).toBe(2 | 16);
    expect(applyRestrictedGrant(noRead, 0, 'all')).toBe(2);
    expect(applyRestrictedGrant(noRead, 2 | 16, 'none')).toBe(16);
  });

  it('序列化：All 转 -1，按 id 升序输出', () => {
    expect(serializePermissions({ 3: PERMISSION_ALL, 1: 3 })).toBe('1#3,3#-1');
  });
});
