import { describe, expect, it } from 'vitest';
import type { FieldMeta } from '@/types/field';
import {
  buildConfigInitialValues,
  cloneConfigSnapshot,
  extractConfigObject,
  isConfigModelDirty,
  isCubeSettingsType,
} from '../configForm';

describe('configForm 设置页纯函数', () => {
  it('extractConfigObject 解包带业务包体与直接配置对象，缺失/非法 data 返回 null', () => {
    expect(extractConfigObject({ data: { data: { title: 'x' } } })).toEqual({ title: 'x' });
    expect(extractConfigObject({ data: { title: 'x' } })).toEqual({ title: 'x' });
    expect(extractConfigObject({ data: { data: null } })).toBeNull();
    expect(extractConfigObject({ data: null })).toBeNull();
    expect(extractConfigObject({ data: [] })).toBeNull();
    expect(extractConfigObject(null)).toBeNull();
    expect(extractConfigObject({})).toBeNull();
  });

  it('脏检查对对象键顺序与 undefined 不敏感，数组顺序与值变化仍判定为脏', () => {
    expect(isConfigModelDirty({ b: 2, a: { y: 1, x: 2 } }, { a: { x: 2, y: 1 }, b: 2 })).toBe(false);
    expect(isConfigModelDirty({ title: 'old', extra: undefined }, { title: 'old' })).toBe(false);
    expect(isConfigModelDirty({ title: 'old', tags: ['a', 'b'] }, { title: 'old', tags: ['b', 'a'] })).toBe(true);
    expect(isConfigModelDirty({ title: 'new' }, { title: 'old' })).toBe(true);
    expect(isConfigModelDirty({ enabled: false }, { enabled: 0 as unknown })).toBe(true);
  });

  it('cloneConfigSnapshot 产生独立深拷贝，外部修改表单对象不影响已保存基线', () => {
    const formValues: Record<string, unknown> = { Title: 'old', nested: { list: [1, 2] } };
    const snapshot = cloneConfigSnapshot(formValues);
    (formValues.nested as { list: number[] }).list.push(3);
    formValues.Title = 'changed';
    expect(snapshot).toEqual({ Title: 'old', nested: { list: [1, 2] } });
    expect(isConfigModelDirty(formValues, snapshot)).toBe(true);
  });

  it('建立初值保留 null/0/false/空串，规范布尔串并按映射关联键回填，缺失键不补默认值', () => {
    const fields = [
      { name: 'UserId', itemType: 'user' },
      { name: 'UserName', itemType: 'user', mapField: 'UserId' },
      { name: 'Enabled', typeName: 'Boolean' },
      { name: 'Count', typeName: 'Int32' },
      { name: 'Empty', typeName: 'String' },
      { name: 'FalseText', typeName: 'String' },
      { name: 'MissingUser', itemType: 'user' },
    ] as unknown as FieldMeta[];
    const values = { userId: 0, enabled: 'true', count: 0, empty: '', falseText: 'false', unknown: 'ignored' };
    const initial = buildConfigInitialValues(fields, values);
    expect(initial).toEqual({
      UserId: 0,
      Enabled: true,
      Count: 0,
      Empty: '',
      FalseText: false,
    });
    expect(Object.prototype.hasOwnProperty.call(initial, 'MissingUser')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(initial, 'UserName')).toBe(false);
  });

  it('只有 /Admin/Cube 魔方设置页展示打开方式，大小写与尾斜杠容错', () => {
    expect(isCubeSettingsType('/Admin/Cube')).toBe(true);
    expect(isCubeSettingsType('/admin/cube/')).toBe(true);
    expect(isCubeSettingsType('/Admin/CubeX')).toBe(false);
    expect(isCubeSettingsType('/Admin/React')).toBe(false);
    expect(isCubeSettingsType('/Admin/Core')).toBe(false);
  });
});
