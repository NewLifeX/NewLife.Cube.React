/**
 * 菜单扁平转换单元测试
 */
import { describe, expect, it } from 'vitest';
import { flattenMenu, resolveMenuRemark, resolveMenuTitle, type MenuTreeItem } from '@/stores/menu';

const tree: MenuTreeItem[] = [
  {
    id: 1,
    name: 'system',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    icon: 'fa-cog',
    visible: true,
    children: [
      {
        id: 2,
        name: 'user',
        displayName: '用户管理',
        parentId: 1,
        url: '/Admin/User',
        icon: 'fa-user',
        visible: true,
        remark: '管理系统用户与权限',
        children: [],
      },
      {
        id: 3,
        name: 'hidden',
        displayName: '隐藏菜单',
        parentId: 1,
        url: '/Admin/Hidden',
        visible: false,
        remark: '   ',
        children: [],
      },
    ],
  },
];

describe('flattenMenu 树转扁平', () => {
  it('扁平化并保留父子关系', () => {
    const flat = flattenMenu(tree);
    expect(flat).toHaveLength(3); // 隐藏节点也保留（供标签页标题解析）
    expect(flat[0].path).toBe('/Admin');
    expect(flat[1].parentId).toBe(1);
  });

  it('保留隐藏节点并标记 visible=false', () => {
    const flat = flattenMenu(tree);
    const hidden = flat.find((m) => m.path === '/Admin/Hidden');
    expect(hidden).toBeDefined();
    expect(hidden?.visible).toBe(false);
  });

  it('可见节点 visible=true', () => {
    const flat = flattenMenu(tree);
    expect(flat.find((m) => m.path === '/Admin/User')?.visible).toBe(true);
  });

  it('保留 /Cube/MenuTree 下发的 remark 描述', () => {
    const flat = flattenMenu(tree);
    expect(flat.find((m) => m.path === '/Admin/User')?.remark).toBe('管理系统用户与权限');
  });

  it('保留 /Cube/MenuTree 下发的 searchable 标记，未标记项保持 undefined', () => {
    const flat = flattenMenu([
      {
        id: 10,
        name: 'tenantUser',
        displayName: '租户关系',
        parentId: 0,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        children: [],
      },
      {
        id: 11,
        name: 'user',
        displayName: '用户管理',
        parentId: 0,
        url: '/Admin/User',
        visible: true,
        children: [],
      },
    ]);
    expect(flat.find((m) => m.path === '/Admin/TenantUser')?.searchable).toBe(false);
    expect(flat.find((m) => m.path === '/Admin/User')?.searchable).toBeUndefined();
  });
});

describe('resolveMenuTitle 菜单标题解析', () => {
  const flat = flattenMenu(tree);

  it('命中返回菜单显示名', () => {
    expect(resolveMenuTitle(flat, '/Admin/User')).toBe('用户管理');
  });

  it('大小写不敏感匹配', () => {
    expect(resolveMenuTitle(flat, '/admin/user')).toBe('用户管理');
  });

  it('未命中返回 fallback', () => {
    expect(resolveMenuTitle(flat, '/No/Such', '默认页面')).toBe('默认页面');
    expect(resolveMenuTitle(flat, '/No/Such')).toBe('');
  });
});

describe('resolveMenuRemark 菜单描述解析', () => {
  const flat = flattenMenu(tree);

  it('命中返回菜单 remark', () => {
    expect(resolveMenuRemark(flat, '/Admin/User')).toBe('管理系统用户与权限');
  });

  it('大小写不敏感匹配', () => {
    expect(resolveMenuRemark(flat, '/admin/user')).toBe('管理系统用户与权限');
  });

  it('未命中返回 fallback', () => {
    expect(resolveMenuRemark(flat, '/No/Such', '默认描述')).toBe('默认描述');
    expect(resolveMenuRemark(flat, '/No/Such')).toBe('');
  });

  it('remark 为空或纯空白时返回 fallback', () => {
    expect(resolveMenuRemark(flat, '/Admin', '默认描述')).toBe('默认描述');
    expect(resolveMenuRemark(flat, '/Admin/Hidden', '默认描述')).toBe('默认描述');
  });
});
