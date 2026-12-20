/**
 * URL/取值工具单元测试
 */
import { describe, expect, it } from 'vitest';
import {
  toPascalCase,
  toCamelCase,
  routeToApiPrefix,
  getValueByKey,
  setValueByKey,
  resolveUrl,
  parseUrlQuery,
  normalizeMenuUrl,
  isExternalUrl,
  toKebabCase,
} from '@/utils/url';

describe('toPascalCase / toCamelCase', () => {
  it('基本转换', () => {
    expect(toPascalCase('device-profile')).toBe('DeviceProfile');
    expect(toPascalCase('user')).toBe('User');
    expect(toCamelCase('User_Name')).toBe('userName');
    expect(toCamelCase('UserName')).toBe('userName');
  });
});

describe('routeToApiPrefix', () => {
  it('路由转 API 前缀（带前导斜杠）', () => {
    expect(routeToApiPrefix('/admin/user')).toBe('/Admin/User');
    expect(routeToApiPrefix('/device/device-profile')).toBe('/Device/DeviceProfile');
    expect(routeToApiPrefix('/')).toBe('/');
  });
});

describe('getValueByKey 大小写不敏感', () => {
  const row = { id: 1, Name: '张三', mobile: '138' };

  it('直接命中', () => {
    expect(getValueByKey(row, 'Name')).toBe('张三');
    expect(getValueByKey(row, 'id')).toBe(1);
  });

  it('Pascal ↔ camel 翻转', () => {
    expect(getValueByKey(row, 'name')).toBe('张三');
    expect(getValueByKey(row, 'Mobile')).toBe('138');
  });

  it('全大写/全小写回退', () => {
    const row2 = { Id: 5, uuid: 'x' };
    expect(getValueByKey(row2, 'id')).toBe(5);
    expect(getValueByKey(row2, 'UUID')).toBe('x');
  });

  it('多字符大小写差异（注入的扩展字段键保持原大小写）', () => {
    // 后端注入的 IExtend.Items 键为 PascalCase（AvatarImage），行 JSON 其余为 camelCase
    const injected = { id: 1, avatarImage: '/Sso/Avatar?id=1', AvatarImage: '/Sso/Avatar?id=1' };
    expect(getValueByKey(injected, 'AvatarImage')).toBe('/Sso/Avatar?id=1');
    expect(getValueByKey(injected, 'avatarImage')).toBe('/Sso/Avatar?id=1');
    expect(getValueByKey(injected, 'AVATARIMAGE')).toBe('/Sso/Avatar?id=1');
    // 大小写任意组合均可命中
    expect(getValueByKey({ roleid: '1' }, 'RoleId')).toBe('1');
    expect(getValueByKey({ DisplayName: '张三' }, 'displayname')).toBe('张三');
  });

  it('不存在返回 undefined', () => {
    expect(getValueByKey(row, 'Nope')).toBeUndefined();
  });

  it('多个同义键共存时精确键优先（服务端保证同义键取值一致）', () => {
    const multi = { userid: 1, userId: 2, userID: 3 };
    expect(getValueByKey(multi, 'userId')).toBe(2);
    expect(getValueByKey(multi, 'USERID')).toBe(1);
  });
});

describe('setValueByKey 大小写不敏感写入', () => {
  it('不存在时新增', () => {
    const data: Record<string, unknown> = {};
    setValueByKey(data, 'name', 1);
    expect(data).toEqual({ name: 1 });
  });

  it('已存在同键（忽略大小写）时覆盖原键', () => {
    const data = { name: 1 };
    setValueByKey(data, 'Name', 2);
    expect(data).toEqual({ name: 2 });

    const data2 = { Name: 1 };
    setValueByKey(data2, 'name', 2);
    expect(data2).toEqual({ Name: 2 });
  });

  it('精确键优先', () => {
    const data = { Name: 1, name: 2 };
    setValueByKey(data, 'Name', 3);
    expect(data).toEqual({ Name: 3, name: 2 });
  });
});

describe('resolveUrl 变量替换', () => {
  it('替换 {Id} 模板', () => {
    expect(resolveUrl('/Admin/User/{Id}', { Id: 42 })).toBe('/Admin/User/42');
    expect(resolveUrl('/Admin/User/{id}', { id: 7 })).toBe('/Admin/User/7');
  });

  it('占位符与行键大小写不一致时仍可替换', () => {
    // 行 JSON camelCase，模板占位符 PascalCase
    expect(resolveUrl('/Admin/User/{Id}', { id: 42 })).toBe('/Admin/User/42');
    expect(resolveUrl('/Admin/UserConnect?userId={Id}', { id: 7 })).toBe('/Admin/UserConnect?userId=7');
  });
});

describe('parseUrlQuery 解析 URL 查询串', () => {
  it('带 ? 前缀解析键值', () => {
    expect(parseUrlQuery('?dtStart=2026-08-01&success=false')).toEqual({
      dtStart: '2026-08-01',
      success: 'false',
    });
  });

  it('不带 ? 也可解析，空值忽略', () => {
    expect(parseUrlQuery('dtStart=2026-08-01&empty=&x=1')).toEqual({ dtStart: '2026-08-01', x: '1' });
  });

  it('无参数返回空对象', () => {
    expect(parseUrlQuery('')).toEqual({});
    expect(parseUrlQuery('?')).toEqual({});
  });
});

describe('resolveUrl 占位符（LIST-16）', () => {
  it('替换 {字段名} 为当前行值', () => {
    expect(resolveUrl('/Admin/Log?linkId={Id}', { Id: 5 })).toBe('/Admin/Log?linkId=5');
  });

  it('替换 {page:参数名} 为页面查询参数（下钻保上下文）', () => {
    expect(resolveUrl('/Admin/Log?q={page:q}', {}, { q: 'abc' })).toBe('/Admin/Log?q=abc');
  });

  it('两类占位符共存，未命中替换为空串', () => {
    expect(
      resolveUrl('/x?f={Id}&q={page:q}&miss={Nothing}', { Id: 7 }, { q: 'k' }),
    ).toBe('/x?f=7&q=k&miss=');
  });
});

describe('normalizeMenuUrl 菜单地址归一', () => {
  it('历史 ~/ 与 /~/ 前缀都转为站点根路径', () => {
    expect(normalizeMenuUrl('~/Admin/User')).toBe('/Admin/User');
    expect(normalizeMenuUrl('/~/Admin/User')).toBe('/Admin/User');
    expect(normalizeMenuUrl('~/Admin/User?tab=list#top')).toBe('/Admin/User?tab=list#top');
    expect(normalizeMenuUrl('/~/Admin/User?tab=list')).toBe('/Admin/User?tab=list');
  });

  it('合并重复斜杠并可选短横线风格', () => {
    expect(normalizeMenuUrl('/Admin//User')).toBe('/Admin/User');
    expect(normalizeMenuUrl('~/Admin/EnergyReport', 'kebab')).toBe('/admin/energy-report');
    expect(toKebabCase('EnergyReport')).toBe('energy-report');
  });

  it('站外地址原样返回，不作为站内路径拼接', () => {
    expect(isExternalUrl('https://example.com/a')).toBe(true);
    expect(isExternalUrl('//example.com/a')).toBe(true);
    expect(isExternalUrl('~/Admin/User')).toBe(false);
    expect(normalizeMenuUrl('https://example.com/a?x=1', 'kebab')).toBe('https://example.com/a?x=1');
    expect(normalizeMenuUrl('//example.com/a', 'kebab')).toBe('//example.com/a');
  });

  it('根路径与空值安全', () => {
    expect(normalizeMenuUrl('/')).toBe('/');
    expect(normalizeMenuUrl('~/')).toBe('/');
    expect(normalizeMenuUrl('')).toBe('');
  });
});
