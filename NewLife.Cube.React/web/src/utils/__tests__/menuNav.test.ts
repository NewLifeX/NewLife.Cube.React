/**
 * 菜单导航辅助测试（B-02）
 */
import { describe, expect, it } from 'vitest';
import {
  buildMenuItemsFromFlat,
  buildMenuTreeFromFlat,
  findRootMenu,
  resolveMenuSelection,
} from '@/utils/menuNav';
import type { FlatMenuItem } from '@/stores/menu';

/** 构造扁平菜单 */
function flat(partial: Partial<FlatMenuItem> & { id: number; path: string }): FlatMenuItem {
  return { name: partial.name ?? `m${partial.id}`, ...partial } as FlatMenuItem;
}

describe('resolveMenuSelection', () => {
  const menus: FlatMenuItem[] = [
    flat({ id: 1, path: '/Admin', name: 'Admin' }),
    flat({ id: 2, path: '/Admin/User', name: 'User', parentId: 1 }),
    flat({ id: 3, path: '/Admin/UserToken', name: 'Token', parentId: 1 }),
    flat({ id: 4, path: '/Cube/Area', name: 'Area' }),
  ];

  it('精确匹配优先', () => {
    expect(resolveMenuSelection(menus, '/Admin/User').selected).toEqual(['/Admin/User']);
  });

  it('子路径按最长前缀命中，并展开父级', () => {
    const hit = resolveMenuSelection(menus, '/Admin/User/Detail/1');
    expect(hit.selected).toEqual(['/Admin/User']);
    expect(hit.openKeys).toEqual(['/Admin']);
  });

  it('大小写不敏感', () => {
    expect(resolveMenuSelection(menus, '/admin/user').selected).toEqual(['/Admin/User']);
  });

  it('父菜单无 url 时按 menu-<id> 展开（与渲染 key 一致）', () => {
    const group: FlatMenuItem[] = [
      flat({ id: 1, path: '', name: 'Group' }),
      flat({ id: 2, path: '/Admin/User', name: 'User', parentId: 1 }),
    ];
    expect(resolveMenuSelection(group, '/Admin/User').openKeys).toEqual(['menu-1']);
  });

  it('未命中返回空', () => {
    expect(resolveMenuSelection(menus, '/Nope')).toEqual({ selected: [], openKeys: [] });
  });
});

describe('buildMenuItemsFromFlat', () => {
  it('过滤 visible=false 与后端区域根菜单', () => {
    const menus: FlatMenuItem[] = [
      flat({ id: 1, path: '/Admin', name: 'Admin' }),
      flat({ id: 2, path: '/Hidden', name: 'Hidden', visible: false }),
      flat({ id: 3, path: '~/Cube', name: 'AreaRoot' }),
    ];
    const items = buildMenuItemsFromFlat(menus);
    expect(items.map((i) => (i as { key: string }).key)).toEqual(['/Admin']);
  });
});

describe('buildMenuTreeFromFlat', () => {
  it('全量扁平列表只渲染根级菜单，子菜单不重复出现在根级', () => {
    const user = flat({ id: 2, path: '/Admin/User', name: 'User', parentId: 1 });
    const role = flat({ id: 3, path: '/Admin/Role', name: 'Role', parentId: 1 });
    const root = flat({ id: 1, path: '/Admin', name: 'Admin', children: [user, role] });
    // flattenMenu 的产出：根、子、子（子项同时存在于扁平列表）
    const menus: FlatMenuItem[] = [root, user, role];

    const items = buildMenuTreeFromFlat(menus) as { key: string; children?: { key: string }[] }[];

    expect(items.map((i) => i.key)).toEqual(['/Admin']);
    expect(items[0].children?.map((i) => i.key)).toEqual(['/Admin/User', '/Admin/Role']);
  });
});

describe('findRootMenu', () => {
  it('按子菜单路径反查一级菜单', () => {
    const child = flat({ id: 2, path: '/Admin/User', name: 'User', parentId: 1 });
    const root = flat({ id: 1, path: '/Admin', name: 'Admin', children: [child] });
    const other = flat({ id: 9, path: '/Cube', name: 'Cube' });
    expect(findRootMenu([root, other], '/Admin/User')?.id).toBe(1);
  });
});
