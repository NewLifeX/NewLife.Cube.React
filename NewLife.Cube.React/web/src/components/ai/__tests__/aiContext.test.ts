/**
 * AI 助手页面上下文的纯函数测试
 *
 * 重点回归：
 * - 表单/详情路径必须剔除动作段，否则后端解析不到实体控制器，fill_form 不生效
 * - `?userId=` 不能误判为表单页
 * - 列表查询条件按 qs 数组语法编码为 UTF-8 Base64（_query）
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearAiListQuery,
  encodeAiQuery,
  entityBasePath,
  getAiListQuery,
  resolveAiTarget,
  resolvePageKind,
  resolveRecordId,
  setAiListQuery,
  stringifyAiQuery,
} from '../aiContext';

/** Base64 → UTF-8 文本 */
function decodeBase64(encoded: string): string {
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

describe('AI 页面上下文', () => {
  afterEach(() => {
    clearAiListQuery('/Admin/User');
    clearAiListQuery('/Admin/Role');
  });

  it('剔除表单与详情动作段', () => {
    expect(entityBasePath('/Admin/User')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Edit')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Add')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/New')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Detail')).toBe('/Admin/User');
    expect(entityBasePath('/Admin/User/Detail/123')).toBe('/Admin/User');
    expect(entityBasePath('/')).toBe('/');
  });

  it('解析 area/controller：动作段不参与，kebab 转 PascalCase', () => {
    expect(resolveAiTarget('/Admin/User/Edit?id=1')).toMatchObject({ area: 'Admin', controller: 'User' });
    expect(resolveAiTarget('/Admin/User/Detail/5')).toMatchObject({ area: 'Admin', controller: 'User' });
    expect(resolveAiTarget('/admin/device-profile')).toMatchObject({
      area: 'Admin',
      controller: 'DeviceProfile',
    });
    expect(resolveAiTarget('/User')).toMatchObject({ area: '', controller: 'User' });
    expect(resolveAiTarget('/')).toMatchObject({ area: '', controller: '' });
  });

  it('页面类型：?userId 是列表页，?id 是表单页，/Detail/1 是详情页', () => {
    expect(resolvePageKind('/Admin/UserToken', '?userId=1')).toBe('list');
    expect(resolvePageKind('/Admin/User', '?userId=1')).toBe('list');
    expect(resolvePageKind('/Admin/User/Edit', '?id=1')).toBe('form');
    expect(resolvePageKind('/Admin/User/Add', '')).toBe('form');
    expect(resolvePageKind('/Admin/User/Detail/1', '')).toBe('detail');
  });

  it('记录编号优先 ?id=，其次 /Detail/{id}', () => {
    expect(resolveRecordId('/Admin/User/Edit', '?id=42')).toBe(42);
    expect(resolveRecordId('/Admin/User/Detail/7', '')).toBe(7);
    expect(resolveRecordId('/Admin/UserToken', '?userId=9')).toBe(0);
    expect(resolveRecordId('/Admin/User/Add', '')).toBe(0);
  });

  it('查询串按 qs 数组语法序列化并跳过空值', () => {
    expect(
      stringifyAiQuery({
        keyword: '张三',
        roleId: [1, 2],
        enabled: false,
        empty: '',
        none: null,
      }),
    ).toBe('keyword=%E5%BC%A0%E4%B8%89&roleId%5B0%5D=1&roleId%5B1%5D=2&enabled=false');
  });

  it('查询条件编码为 UTF-8 Base64，后端可还原', () => {
    const encoded = encodeAiQuery({ keyword: '张三', roleId: [1, 2] });
    expect(decodeBase64(encoded)).toBe('keyword=%E5%BC%A0%E4%B8%89&roleId%5B0%5D=1&roleId%5B1%5D=2');
    expect(encodeAiQuery({})).toBe('');
  });

  it('列表查询桥按实体路径隔离且大小写不敏感', () => {
    setAiListQuery('/Admin/User', { keyword: 'abc' });
    expect(getAiListQuery('/Admin/User')).toEqual({ keyword: 'abc' });
    expect(getAiListQuery('/admin/user')).toEqual({ keyword: 'abc' });
    // 表单路径归一化后仍命中同一实体
    expect(getAiListQuery('/Admin/User/Edit')).toEqual({ keyword: 'abc' });
    expect(getAiListQuery('/Admin/Role')).toEqual({});

    clearAiListQuery('/Admin/User');
    expect(getAiListQuery('/Admin/User')).toEqual({});
  });
});
