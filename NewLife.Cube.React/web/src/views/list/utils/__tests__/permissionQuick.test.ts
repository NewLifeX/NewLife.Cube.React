/**
 * 权限整菜单快捷操作纯逻辑（SPA-49r）
 *
 * 覆盖：平铺权限树、受限模式可切换位求交、快捷授权在受限/非受限下的授予结果、
 * 权限串序列化（All → -1）。
 */
import { describe, expect, it } from 'vitest';
import {
  PERMISSION_ALL,
  buildQuickGranted,
  collectSubtreeIds,
  editableFlags,
  flattenPermissionTree,
  serializePermissions,
  type PermissionNode,
} from '../permission';

/** 两级权限树：一级菜单含两个子菜单，子菜单各自不同权限位 */
const TREE: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    flags: [{ value: 1, name: '查看' }],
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
        owned: 1 | 2,
      },
      {
        id: 12,
        name: 'Role',
        displayName: '角色',
        flags: [
          { value: 1, name: '查看' },
          { value: 4, name: '修改' },
        ],
        owned: 4,
      },
    ],
  },
];

describe('权限树快捷操作（SPA-49r）', () => {
  it('平铺整棵树，包含所有子孙菜单', () => {
    expect(flattenPermissionTree(TREE).map((n) => n.id)).toEqual([1, 11, 12]);
    expect(collectSubtreeIds(TREE, 1)).toEqual([1, 11, 12]);
  });

  it('受限模式只允许切换自己拥有的权限位', () => {
    const user = flattenPermissionTree(TREE).find((n) => n.id === 11)!;
    expect(editableFlags(user, false)).toEqual([1, 2, 4, 8]);
    expect(editableFlags(user, true)).toEqual([1, 2]);
    const role = flattenPermissionTree(TREE).find((n) => n.id === 12)!;
    // 只持有「修改」(4)：查看位不可动
    expect(editableFlags(role, true)).toEqual([4]);
  });

  it('非受限：全部=All、只读=1、清空=不写入', () => {
    expect(buildQuickGranted(TREE, 1, 'all')).toEqual({ 1: PERMISSION_ALL, 11: PERMISSION_ALL, 12: PERMISSION_ALL });
    expect(buildQuickGranted(TREE, 1, 'readonly')).toEqual({ 1: 1, 11: 1, 12: 1 });
    expect(buildQuickGranted(TREE, 1, 'none')).toEqual({});
  });

  it('受限：全部只授予自有位，只读仅在有查看位时授予', () => {
    // 1 号菜单未下发 owned（无自有位）→ 不写入；11 得 查看|添加，12 得 修改
    expect(buildQuickGranted(TREE, 1, 'all', true)).toEqual({ 11: 1 | 2, 12: 4 });
    // 12 号菜单没有持有查看位 → 只读不给它授予任何位；1 号菜单无自有位同样不写入
    expect(buildQuickGranted(TREE, 1, 'readonly', true)).toEqual({ 11: 1 });
  });

  it('序列化：All 转 -1，按 id 升序输出', () => {
    expect(serializePermissions({ 3: PERMISSION_ALL, 1: 3 })).toBe('1#3,3#-1');
  });
});
