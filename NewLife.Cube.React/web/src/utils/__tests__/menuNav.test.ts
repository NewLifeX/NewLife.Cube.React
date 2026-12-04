/**
 * 菜单导航辅助测试（B-02）
 */
import { describe, expect, it } from 'vitest';
import { buildMenuItemsFromFlat, findRootMenu, resolveMenuSelection } from '@/utils/menuNav';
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

describe('findRootMenu', () => {
  it('按子菜单路径反查一级菜单', () => {
    const child = flat({ id: 2, path: '/Admin/User', name: 'User', parentId: 1 });
    const root = flat({ id: 1, path: '/Admin', name: 'Admin', children: [child] });
    const other = flat({ id: 9, path: '/Cube', name: 'Cube' });
    expect(findRootMenu([root, other], '/Admin/User')?.id).toBe(1);
  });
});
