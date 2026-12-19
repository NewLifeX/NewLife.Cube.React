/**
 * UserNav 纯逻辑测试
 *
 * 覆盖：目标编号解析、路径识别、本人账户 / 管理员 / 非管理员分支、
 * 多租户开关、激活态、链接与查询参数、隐藏条件。
 */
import { describe, expect, it } from 'vitest';
import {
  buildUserNavModel,
  parseUserId,
  resolveAccountKey,
  resolveTargetUserId,
  resolveUserRouteKey,
} from '../userNav';

describe('userNav —— 目标编号解析', () => {
  it.each([
    [7, 7],
    ['7', 7],
    [' 42 ', 42],
    [['9', '10'], 9],
    [0, 0],
    [-1, 0],
    ['0', 0],
    ['-5', 0],
    ['1.5', 0],
    ['1e3', 0],
    ['0x10', 0],
    ['7abc', 0],
    ['', 0],
    [null, 0],
    [undefined, 0],
    [Number.NaN, 0],
    [Number.MAX_SAFE_INTEGER + 1, 0],
  ])('parseUserId(%j) = %i', (value, expected) => {
    expect(parseUserId(value)).toBe(expected);
  });

  it('路由参数优先于 userId，userId 优先于 Id；关联列表的普通 id 不当作目标用户', () => {
    expect(resolveTargetUserId({ path: '/Admin/User/Detail/12', query: { userId: '99' } })).toBe(12);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { userId: '14', Id: '13' } })).toBe(14);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { Id: '13' } })).toBe(13);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { id: '15' } })).toBe(15);
    expect(resolveTargetUserId({ path: '/Admin/Log', query: { id: '99' } })).toBe(0);
    expect(resolveTargetUserId({ path: '/Admin/Log', query: { userId: '7', id: '99' } })).toBe(7);
  });

  it('资料详情与编辑页支持路由 id、userId、Id 三种来源', () => {
    expect(resolveTargetUserId({ path: '/Admin/User/Edit', query: { id: '14' } })).toBe(14);
    expect(resolveTargetUserId({ path: '/Admin/User/Edit', query: { userId: '15', Id: '16' } })).toBe(15);
    expect(resolveTargetUserId({ path: '/Admin/User/Edit/18', query: {} })).toBe(18);
  });
});

describe('userNav —— 路径识别', () => {
  it('识别本人账户的三种路径', () => {
    expect(resolveAccountKey('/profile')).toBe('profile');
    expect(resolveAccountKey('/profile/security?tab=1')).toBe('security');
    expect(resolveAccountKey('/profile/tenants/')).toBe('tenants');
    expect(resolveAccountKey('/Admin/User')).toBeNull();
  });

  it('识别用户相关路径并兼容 kebab / snake 命名', () => {
    expect(resolveUserRouteKey('/Admin/User/Detail')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/User/Detail/42')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/User/Edit?Id=42')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/UserConnect')).toBe('binds');
    expect(resolveUserRouteKey('/Admin/UserToken')).toBe('tokens');
    expect(resolveUserRouteKey('/Admin/OAuthLog')).toBe('oauth');
    expect(resolveUserRouteKey('/admin/o-auth-log')).toBe('oauth');
    expect(resolveUserRouteKey('/admin/user-token')).toBe('tokens');
    expect(resolveUserRouteKey('/admin/notification_record')).toBe('notices');
    expect(resolveUserRouteKey('/Admin/Log')).toBe('logs');
    expect(resolveUserRouteKey('/Admin/User')).toBeNull();
    expect(resolveUserRouteKey('/Admin/LogDetail')).toBeNull();
  });
});

describe('userNav —— 本人账户导航（自己）', () => {
  it('多租户开启时显示三项，并标出当前页', () => {
    const model = buildUserNavModel({ path: '/profile/security', enableTenant: true });
    expect(model?.kind).toBe('account');
    expect(model?.targetId).toBe(0);
    expect(model?.items.map((item) => [item.key, item.path, item.active])).toEqual([
      ['profile', '/profile', false],
      ['security', '/profile/security', true],
      ['tenants', '/profile/tenants', false],
    ]);
    expect(model?.items.every((item) => Object.keys(item.query).length === 0)).toBe(true);
  });

  it('多租户关闭时只有两项；已经位于租户页时保留入口避免标签消失', () => {
    const closed = buildUserNavModel({ path: '/profile', enableTenant: false });
    expect(closed?.items.map((item) => item.key)).toEqual(['profile', 'security']);

    const onTenants = buildUserNavModel({ path: '/profile/tenants', enableTenant: false });
    expect(onTenants?.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(onTenants?.items[2].active).toBe(true);

    // 只有严格 true 才显示；缺失同 false
    expect(buildUserNavModel({ path: '/profile' })?.items.map((item) => item.key)).toEqual([
      'profile',
      'security',
    ]);
  });

  it('普通列表页不显示账户导航', () => {
    expect(buildUserNavModel({ path: '/Admin/User', enableTenant: true })).toBeNull();
  });
});

describe('userNav —— 管理员查看指定用户', () => {
  it('系统管理员在令牌页获得完整六项，目标编号写入查询参数', () => {
    const model = buildUserNavModel({
      path: '/Admin/UserToken',
      query: { userId: '42', pageIndex: '2' },
      isSystemAdmin: true,
    });

    expect(model?.kind).toBe('user');
    expect(model?.targetId).toBe(42);
    expect(model?.items.map((item) => item.key)).toEqual([
      'basic',
      'binds',
      'tokens',
      'oauth',
      'logs',
      'notices',
    ]);
    expect(model?.items.map((item) => item.path)).toEqual([
      '/Admin/User/Detail/42',
      '/Admin/UserConnect',
      '/Admin/UserToken',
      '/Admin/OAuthLog',
      '/Admin/Log',
      '/Admin/NotificationRecord',
    ]);
    expect(model?.items.every((item) => item.active === (item.key === 'tokens'))).toBe(true);
    expect(model?.items[0].query).toEqual({});
    expect(model?.items[1].query).toEqual({ userId: '42' });
    expect(model?.items[5].query).toEqual({ userId: '42', channel: 'InApp' });
    // 仅保留目标相关参数，不复制无关筛选参数
    expect(model?.items[2].query).not.toHaveProperty('pageIndex');
  });

  it('资料详情 / 编辑页都以资料详情为激活项；路由参数与 query 两种地址均可用', () => {
    const detail = buildUserNavModel({
      path: '/Admin/User/Detail/42',
      isSystemAdmin: true,
    });
    expect(detail?.targetId).toBe(42);
    expect(detail?.items.find((item) => item.active)?.key).toBe('basic');

    const edit = buildUserNavModel({
      path: '/Admin/User/Edit',
      query: { Id: '42' },
      isSystemAdmin: true,
    });
    expect(edit?.targetId).toBe(42);
    expect(edit?.items.find((item) => item.active)?.key).toBe('basic');
    expect(edit?.items[0].path).toBe('/Admin/User/Detail/42');
  });

  it('资料详情页上的 ?tab= 不影响 UserNav 激活项', () => {
    const model = buildUserNavModel({
      path: '/Admin/User/Detail/42',
      query: { tab: 'tokens' },
      isSystemAdmin: true,
    });
    expect(model?.items.find((item) => item.active)?.key).toBe('basic');
  });

  it('缺少目标编号或路径不匹配时不显示', () => {
    expect(buildUserNavModel({ path: '/Admin/UserToken', isSystemAdmin: true })).toBeNull();
    expect(
      buildUserNavModel({ path: '/Admin/UserToken', query: { userId: 'abc' }, isSystemAdmin: true }),
    ).toBeNull();
    expect(
      buildUserNavModel({ path: '/Cube/Widget', query: { userId: '2' }, isSystemAdmin: true }),
    ).toBeNull();
    expect(buildUserNavModel({ path: '/Admin/User/Detail/abc', isSystemAdmin: true })).toBeNull();
  });
});

describe('userNav —— 非管理员与权限边界', () => {
  it('非系统管理员不能通过查询参数打开他人上下文', () => {
    expect(
      buildUserNavModel({ path: '/Admin/UserToken', query: { userId: '2' }, isSystemAdmin: false }),
    ).toBeNull();
    expect(
      buildUserNavModel({ path: '/Admin/UserToken', query: { userId: '2' }, isSystemAdmin: true }),
    ).not.toBeNull();
    // 字段缺失或非布尔 true 同样拒绝
    expect(buildUserNavModel({ path: '/Admin/Log', query: { userId: '1' } })).toBeNull();
    expect(
      buildUserNavModel({
        path: '/Admin/Log',
        query: { userId: '1' },
        isSystemAdmin: 'true' as unknown as boolean,
      }),
    ).toBeNull();
  });
});
