/**
 * 菜单搜索单元测试
 *
 * 覆盖：显示名/拼音/首字母/父级路径匹配、隐藏菜单参与、无路径节点过滤、排序与条数上限。
 */
import { describe, expect, it } from 'vitest';
import {
  getMenuPath,
  getRecentMenus,
  getSearchTokens,
  highlightSegments,
  isSearchableMenu,
  searchMenus,
} from '../menuSearch';
import type { FlatMenuItem } from '@/stores/menu';

/** 构造扁平菜单项 */
function menu(partial: Partial<FlatMenuItem> & Pick<FlatMenuItem, 'id' | 'name'>): FlatMenuItem {
  return { path: '', visible: true, ...partial };
}

const menus: FlatMenuItem[] = [
  menu({ id: 1, name: 'system', title: '系统管理', path: '/Admin', pinYin: 'xitongguanli', initials: 'xtgl' }),
  menu({
    id: 2,
    name: 'user',
    title: '用户管理',
    path: '/Admin/User',
    parentId: 1,
    pinYin: 'yonghuguanli',
    initials: 'yhgl',
  }),
  menu({
    id: 3,
    name: 'hidden',
    title: '用户在线',
    path: '/Admin/UserOnline',
    parentId: 1,
    visible: false,
    pinYin: 'yonghuxianza i',
    initials: 'yhxz',
  }),
  menu({ id: 4, name: 'Group', title: '', path: '', children: [] }),
  menu({ id: 5, name: 'area-root', title: '区域', path: '~' }),
  menu({
    id: 9,
    name: 'audit',
    title: '审计日志',
    path: '~/Admin/Log',
    parentId: 1,
    pinYin: 'shenjirizhi',
  }),
  menu({
    id: 6,
    name: 'tenantUser',
    title: '租户关系',
    path: '/Admin/TenantUser',
    parentId: 1,
    visible: false,
    searchable: false,
  }),
];

describe('getSearchTokens', () => {
  it('按空白切分并忽略大小写', () => {
    expect(getSearchTokens('  System  USER ')).toEqual(['system', 'user']);
    expect(getSearchTokens('')).toEqual([]);
  });
});

describe('isSearchableMenu', () => {
  it('隐藏菜单可搜索，无路径与后端区域根菜单不参与', () => {
    expect(isSearchableMenu(menus[2])).toBe(true);
    expect(isSearchableMenu(menus[3])).toBe(false);
    expect(isSearchableMenu(menus[4])).toBe(false);
    expect(isSearchableMenu(menus.find((m) => m.id === 9)!)).toBe(true);
  });

  it('显式 searchable=false 不参与，未标记或 searchable=true 沿用原行为', () => {
    expect(isSearchableMenu(menus.find((m) => m.id === 6)!)).toBe(false);
    expect(isSearchableMenu(menu({ id: 7, name: 'legacy', path: '/Admin/Legacy' }))).toBe(true);
    expect(isSearchableMenu(menu({ id: 8, name: 'explicit', path: '/Admin/Explicit', searchable: true }))).toBe(true);
  });
});

describe('getMenuPath', () => {
  it('沿 parentId 拼接显示名路径', () => {
    expect(getMenuPath(menus, menus[1])).toBe('系统管理 › 用户管理');
  });
});

describe('searchMenus', () => {
  it('显示名包含匹配', () => {
    const out = searchMenus(menus, '用户');
    expect(out.map((r) => r.menu.name)).toEqual(['user', 'hidden']);
  });

  it('拼音全拼与首字母匹配', () => {
    expect(searchMenus(menus, 'yonghu').map((r) => r.menu.name)).toContain('user');
    expect(searchMenus(menus, 'yhgl').map((r) => r.menu.name)).toEqual(['user']);
  });

  it('多关键字可跨父级路径命中', () => {
    const out = searchMenus(menus, '系统 用户');
    expect(out.map((r) => r.menu.name)).toEqual(['user', 'hidden']);
    expect(searchMenus(menus, 'xitong yhgl').map((r) => r.menu.name)).toEqual(['user']);
  });

  it('隐藏菜单参与搜索', () => {
    expect(searchMenus(menus, '在线').map((r) => r.menu.name)).toEqual(['hidden']);
  });

  it('显式 searchable=false 的菜单不参与搜索（含父级路径命中）', () => {
    expect(searchMenus(menus, '租户')).toEqual([]);
    expect(searchMenus(menus, '租户关系')).toEqual([]);
    expect(searchMenus(menus, '系统 租户')).toEqual([]);
  });

  it('无路径节点与裸区域根占位不参与', () => {
    expect(searchMenus(menus, 'Group')).toEqual([]);
    expect(searchMenus(menus, '区域')).toEqual([]);
  });

  it('历史 ~/ 前缀与 /~/ 前缀的菜单可搜索并命中所属路径', () => {
    const out = searchMenus(menus, '审计');
    expect(out.map((r) => r.menu.name)).toEqual(['audit']);
    expect(out[0].path).toBe('系统管理 › 审计日志');
    expect(searchMenus(menus, '/Admin/Log').map((r) => r.menu.name)).toEqual(['audit']);
    expect(searchMenus(menus, 'xitong shenji').map((r) => r.menu.name)).toEqual(['audit']);
  });

  it('精确显示名优先于包含匹配', () => {
    const list = [
      menu({ id: 10, name: 'a', title: '用户管理', path: '/a' }),
      menu({ id: 11, name: 'b', title: '用户', path: '/b' }),
    ];
    expect(searchMenus(list, '用户')[0].menu.name).toBe('b');
  });

  it('限制返回条数', () => {
    const list = Array.from({ length: 20 }, (_, i) => menu({ id: i + 1, name: `m${i}`, title: `菜单${i}`, path: `/m/${i}` }));
    expect(searchMenus(list, '菜单', 5)).toHaveLength(5);
  });

  it('最近使用优先于同等及更高质量的普通匹配', () => {
    const list = [
      menu({ id: 20, name: 'a', title: '用户管理', path: '/a' }),
      menu({ id: 21, name: 'b', title: '用户', path: '/b' }),
    ];
    // 无历史时精确的“用户”优先
    expect(searchMenus(list, '用户')[0].menu.name).toBe('b');
    // 最近使用过“用户管理”后提升到首位，兼容旧 ~/ 历史键
    expect(searchMenus(list, '用户', 10, ['~/a'])[0].menu.name).toBe('a');
  });
});

describe('getRecentMenus / highlightSegments', () => {
  it('按最近顺序返回、去重、过滤失效与 searchable=false，并兼容归一后的键', () => {
    const out = getRecentMenus(
      menus,
      [
        '/Admin/Log',
        '~/Admin/Verified',
        '/Admin/TenantUser',
        '/not-exist',
        '~/Admin/Log',
        '~/Admin/UserOnline',
        '/Admin/User',
      ],
      3,
    );
    expect(out.map((r) => r.menu.name)).toEqual(['audit', 'hidden', 'user']);
    expect(out[0].path).toBe('系统管理 › 审计日志');
  });

  it('空菜单/空历史返回空数组', () => {
    expect(getRecentMenus(menus, [])).toEqual([]);
    expect(getRecentMenus([], ['/Admin/User'])).toEqual([]);
    expect(getRecentMenus(undefined, ['/Admin/User'])).toEqual([]);
  });

  it('默认最多返回 8 条最近使用', () => {
    const list = Array.from({ length: 10 }, (_, i) =>
      menu({ id: 30 + i, name: `recent${i}`, path: `/recent/${i}` }),
    );
    const recent = list.map((item) => item.path).reverse();
    const out = getRecentMenus(list, recent);
    expect(out).toHaveLength(8);
    expect(out[0].menu.path).toBe('/recent/9');
  });

  it('首词高亮返回纯文本片段，只包裹首个命中', () => {
    expect(highlightSegments('用户用户管理', '用户')).toEqual([
      { text: '用户', match: true },
      { text: '用户管理', match: false },
    ]);
    expect(highlightSegments('用户管理', '不存在')).toEqual([{ text: '用户管理', match: false }]);
    expect(highlightSegments('', 'x')).toEqual([]);
    expect(highlightSegments('用户管理', '')).toEqual([{ text: '用户管理', match: false }]);
  });
});
