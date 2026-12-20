/**
 * 菜单导航辅助测试（B-02）
 */
import { describe, expect, it, vi } from 'vitest';
import {
  buildMenuItemsFromFlat,
  buildMenuTreeFromFlat,
  findRootMenu,
  openMenuTarget,
  resolveMenuTarget,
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

  it('菜单 URL 带 ~/ 或 /~/ 前缀时归一后高亮并展开父级', () => {
    const list: FlatMenuItem[] = [
      flat({ id: 1, path: '/Admin', name: 'Admin' }),
      flat({ id: 2, path: '~/Admin/User', name: 'User', parentId: 1 }),
      flat({ id: 3, path: '/~/Admin/Role', name: 'Role', parentId: 1 }),
    ];
    expect(resolveMenuSelection(list, '/admin/user').selected).toEqual(['/Admin/User']);
    expect(resolveMenuSelection(list, '/Admin/Role')).toEqual({
      selected: ['/Admin/Role'],
      openKeys: ['/Admin'],
    });
    expect(resolveMenuSelection(list, '/Admin/User/Detail/1').selected).toEqual(['/Admin/User']);
  });
});

describe('buildMenuItemsFromFlat', () => {
  it('过滤 visible=false 与后端区域根菜单', () => {
    const menus: FlatMenuItem[] = [
      flat({ id: 1, path: '/Admin', name: 'Admin' }),
      flat({ id: 2, path: '/Hidden', name: 'Hidden', visible: false }),
      flat({ id: 3, path: '~', name: 'AreaRoot' }),
    ];
    const items = buildMenuItemsFromFlat(menus);
    expect(items.map((i) => (i as { key: string }).key)).toEqual(['/Admin']);
  });

  it('历史 ~/ 与 /~/ 菜单归一为站内 key，不再被误当作区域根过滤', () => {
    const items = buildMenuItemsFromFlat([
      flat({ id: 1, path: '~/Admin/User', name: 'User' }),
      flat({ id: 2, path: '/~/Admin/Role', name: 'Role' }),
      flat({ id: 3, path: 'https://example.com/doc', name: 'Doc' }),
    ]) as { key: string }[];
    expect(items.map((i) => i.key)).toEqual([
      '/Admin/User',
      '/Admin/Role',
      'https://example.com/doc',
    ]);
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

describe('resolveMenuTarget / openMenuTarget 打开规则', () => {
  const internal = flat({ id: 1, path: '~/Admin/User', name: 'User' });
  const newWindow = flat({ id: 2, path: '~/Admin/Print', name: 'Print', newWindow: true });
  const external = flat({ id: 3, path: 'https://example.com/report', name: 'Report' });
  const externalNewWindow = flat({
    id: 4,
    path: 'https://example.com/help',
    name: 'Help',
    newWindow: true,
  });

  it('优先级：newWindow > 站外整页 > 站内 SPA，且站内路径归一', () => {
    expect(resolveMenuTarget(internal, internal.path)).toEqual({
      kind: 'route',
      url: '/Admin/User',
    });
    expect(resolveMenuTarget(newWindow, newWindow.path)).toEqual({
      kind: 'newWindow',
      url: '/Admin/Print',
    });
    expect(resolveMenuTarget(external, external.path)).toEqual({
      kind: 'external',
      url: 'https://example.com/report',
    });
    expect(resolveMenuTarget(externalNewWindow, externalNewWindow.path)).toEqual({
      kind: 'newWindow',
      url: 'https://example.com/help',
    });
    expect(resolveMenuTarget('', undefined)).toEqual({ kind: 'none', url: '' });
    expect(resolveMenuTarget('   ', undefined)).toEqual({ kind: 'none', url: '' });
  });

  it('newWindow 调用 window.open(_blank, noopener,noreferrer)，不触发 navigate', () => {
    const open = vi.fn(() => null);
    const assign = vi.fn();
    const navigate = vi.fn();
    expect(openMenuTarget(newWindow, newWindow.path, navigate, { open, assign })).toBe('newWindow');
    expect(open).toHaveBeenCalledWith('/Admin/Print', '_blank', 'noopener,noreferrer');
    expect(assign).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('外链整页跳转，不进入 SPA navigate，也不调用 window.open', () => {
    const open = vi.fn(() => null);
    const assign = vi.fn();
    const navigate = vi.fn();
    expect(openMenuTarget(external, external.path, navigate, { open, assign })).toBe('external');
    expect(assign).toHaveBeenCalledWith('https://example.com/report');
    expect(open).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('站内路径只走 navigate，并归一 ~/ 与 /~/ 前缀', () => {
    const navigate = vi.fn();
    const open = vi.fn(() => null);
    const assign = vi.fn();
    expect(openMenuTarget(internal, internal.path, navigate, { open, assign })).toBe('route');
    expect(navigate).toHaveBeenLastCalledWith('/Admin/User');
    expect(
      openMenuTarget({ path: '/~/Admin/Role' }, '/~/Admin/Role', navigate, { open, assign }),
    ).toBe('route');
    expect(navigate).toHaveBeenLastCalledWith('/Admin/Role');
    expect(open).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
