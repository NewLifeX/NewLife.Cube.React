/**
 * 大小写不敏感数据访问单元测试
 *
 * 契约：读取字段时精确匹配优先，未命中再按大小写不敏感匹配；
 * 代理不复制、不改写原始数据，枚举与序列化行为保持一致。
 */
import { describe, expect, it } from 'vitest';
import {
  caseInsensitive,
  getFieldValue,
  resolveKey,
  setFieldValue,
  wrapResponseData,
} from '@/utils/caseInsensitive';

/** 测试用：去掉类型约束，便于按任意大小写读取代理字段 */
const ci = <T>(value: T): any => caseInsensitive(value);

describe('resolveKey 精确优先、大小写兜底', () => {
  it('精确命中返回原键', () => {
    expect(resolveKey({ UserId: 5 }, 'UserId')).toBe('UserId');
    expect(resolveKey({ userId: 5 }, 'userId')).toBe('userId');
  });

  it('精确未命中时按大小写不敏感匹配', () => {
    expect(resolveKey({ UserId: 5 }, 'userid')).toBe('UserId');
    expect(resolveKey({ userid: 5 }, 'UserId')).toBe('userid');
  });

  it('同时存在多个同义键时精确键优先', () => {
    const row = { userid: 1, userId: 2, userID: 3 };
    expect(resolveKey(row, 'userId')).toBe('userId');
    // 无精确键时任一大小写变体均可（服务端保证同义键取值相同）
    expect(resolveKey(row, 'USERID')).toBe('userid');
  });

  it('未命中与空输入返回 undefined', () => {
    expect(resolveKey({ name: 'x' }, 'age')).toBeUndefined();
    expect(resolveKey(null, 'name')).toBeUndefined();
    expect(resolveKey({ name: 'x' }, '')).toBeUndefined();
    expect(resolveKey('text', 'length')).toBeUndefined();
  });
});

describe('getFieldValue / setFieldValue', () => {
  it('读取：精确优先、大小写兜底', () => {
    const row = { UserId: 1, name: '张三' };
    expect(getFieldValue(row, 'UserId')).toBe(1);
    expect(getFieldValue(row, 'userid')).toBe(1);
    expect(getFieldValue(row, 'NAME')).toBe('张三');
    expect(getFieldValue(row, 'missing')).toBeUndefined();
    expect(getFieldValue(null, 'name')).toBeUndefined();
  });

  it('读取：多个同义键时精确键优先', () => {
    const row = { userid: 1, userId: 2 };
    expect(getFieldValue(row, 'userId')).toBe(2);
    expect(getFieldValue(row, 'userID')).toBe(1);
  });

  it('写入：覆盖已存在的大小写变体，不产生重复键', () => {
    const data: Record<string, unknown> = { Name: '旧' };
    setFieldValue(data, 'name', '新');
    expect(data).toEqual({ Name: '新' });
  });

  it('写入：精确键优先，其次才回退其它大小写变体', () => {
    const data: Record<string, unknown> = { userid: 1, userId: 2 };
    setFieldValue(data, 'userId', 3);
    expect(data).toEqual({ userid: 1, userId: 3 });
  });

  it('写入：不存在时新增原键', () => {
    const data: Record<string, unknown> = {};
    setFieldValue(data, 'UserId', 7);
    expect(data).toEqual({ UserId: 7 });
  });
});

describe('caseInsensitive 代理', () => {
  it('任意大小写均可读取字段', () => {
    const row = ci({ userId: 5, DisplayName: '张三' });
    expect(row.userId).toBe(5);
    expect(row.UserId).toBe(5);
    expect(row.USERID).toBe(5);
    expect(row.displayName).toBe('张三');
    expect(row.DISPLAYNAME).toBe('张三');
  });

  it('同时存在多个同义键时，精确命中优先', () => {
    const row = ci({ userid: 1, userId: 2 });
    expect(row.userId).toBe(2);
    expect(row.userid).toBe(1);
  });

  it('嵌套对象与数组递归生效', () => {
    const data = ci({
      Rows: [{ Id: 1, Name: 'a' }, { Id: 2, Name: 'b' }],
      Meta: { Total: 2 },
    });
    expect(data.rows.map((r: Record<string, unknown>) => r.name)).toEqual(['a', 'b']);
    expect(data.meta.total).toBe(2);
    expect(data.Rows[0].Name).toBe('a');
    expect(Array.isArray(data.rows)).toBe(true);
  });

  it('不改变枚举与序列化行为（不伪造键）', () => {
    const source = { UserId: 1, Name: 'x' };
    const proxy = ci(source);
    expect(Object.keys(proxy)).toEqual(['UserId', 'Name']);
    expect(JSON.stringify(proxy)).toBe(JSON.stringify(source));
    expect('UserId' in proxy).toBe(true);
    expect('userId' in proxy).toBe(true);
    expect('missing' in proxy).toBe(false);
  });

  it('写入复用已存在的大小写变体', () => {
    const data = ci({ Name: '旧' });
    data.name = '新';
    expect(data.Name).toBe('新');
    expect(Object.keys(data)).toEqual(['Name']);
  });

  it('删除命中大小写变体', () => {
    const data = ci({ Name: 'x', id: 1 });
    delete data.name;
    expect(Object.keys(data)).toEqual(['id']);
  });

  it('同一对象复用同一代理，宿主对象与原始值原样返回', () => {
    const source = { Id: 1 };
    expect(caseInsensitive(source)).toBe(caseInsensitive(source));
    expect(caseInsensitive(caseInsensitive(source))).toBe(caseInsensitive(source));

    const date = new Date(0);
    expect(caseInsensitive(date)).toBe(date);
    expect(caseInsensitive('text')).toBe('text');
    expect(caseInsensitive(null)).toBeNull();
    expect(caseInsensitive(undefined)).toBeUndefined();
  });

  it('公共原型对象不被代理', () => {
    const proxy = ci({ Id: 1 });
    expect(proxy.__proto__).toBe(Object.prototype);
    expect(caseInsensitive(Object.prototype)).toBe(Object.prototype);
    expect(ci([1]).__proto__).toBe(Array.prototype);
    expect(caseInsensitive(Array.prototype)).toBe(Array.prototype);
  });

  it('数组方法（map/filter/迭代）保持原生行为', () => {
    const list = ci([{ Id: 1 }, { Id: 2 }]);
    expect(list.map((x: Record<string, unknown>) => x.id)).toEqual([1, 2]);
    expect([...list].length).toBe(2);
    expect(list.filter((x: Record<string, unknown>) => Number(x.ID) > 1)).toHaveLength(1);
  });
});

describe('wrapResponseData 响应体包装', () => {
  it('包装响应 data，并兼容空响应', () => {
    const response = { data: { Code: 0, Data: { UserId: 7 } } };
    wrapResponseData(response);
    const envelope = ci(response.data);
    expect(envelope.code).toBe(0);
    expect(envelope.data.userid).toBe(7);
    // 原对象未被改写键名
    expect(Object.keys(response.data)).toEqual(['Code', 'Data']);

    expect(() => wrapResponseData(null)).not.toThrow();
    const empty: { data?: unknown } = {};
    wrapResponseData(empty);
    expect(empty.data).toBeUndefined();
  });
});
