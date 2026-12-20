/**
 * 列表搜索参数归一测试：区间后缀、日期数组、多选逗号串与空值清理。
 */
import { describe, expect, it } from 'vitest';
import type { FieldMapping } from '@newlifex/cube';
import {
  buildSearchParams,
  searchLockKeys,
  splitSearchFields,
} from '@/views/list/utils/searchParams';
import type { FieldMeta } from '@/types/field';

const field = (name: string, extra: Record<string, unknown> = {}): FieldMapping => ({
  widget: 'text',
  field: { name, typeName: 'String', displayName: name, ...extra },
});

describe('buildSearchParams', () => {
  it('数值区间拆成 _min/_max，保留 0 与防 XSS 无关的空值清理', () => {
    const fields = [field('CreateUserId', { typeName: 'Int32' })];
    expect(buildSearchParams(fields, { CreateUserId: [0, 9] })).toEqual({
      CreateUserId_min: 0,
      CreateUserId_max: 9,
    });
    expect(buildSearchParams(fields, { CreateUserId: [null, 0] })).toEqual({ CreateUserId_max: 0 });
    expect(buildSearchParams(fields, { CreateUserId: ['', null] })).toEqual({});
  });

  it('时长/时间区间同样使用 _min/_max', () => {
    const fields = [field('Duration', { typeName: 'TimeSpan' })];
    expect(buildSearchParams(fields, { Duration: ['08:00:00', '18:30:00'] })).toEqual({
      Duration_min: '08:00:00',
      Duration_max: '18:30:00',
    });
  });

  it('kind=range 仍提交起止两参', () => {
    const fields = [field('dtStart', { typeName: 'DateTime', kind: 'range', end: 'dtEnd', field: 'CreateTime' })];
    expect(buildSearchParams(fields, { dtStart: ['2026-01-01', '2026-01-31'] })).toEqual({
      dtStart: '2026-01-01',
      dtEnd: '2026-01-31',
    });
  });

  it('日期时间区间保持字段名数组，单选枚举保持码值', () => {
    const fields = [
      field('CreateTime', { typeName: 'DateTime', itemType: 'daterange' }),
      field('Sex', { typeName: 'Int32', itemType: 'singleSelect', dataSource: { '1': '男' } }),
    ];
    expect(buildSearchParams(fields, { CreateTime: ['2026-01-01', '2026-01-02'], Sex: 1 })).toEqual({
      CreateTime: ['2026-01-01', '2026-01-02'],
      Sex: 1,
    });
  });

  it('多选数组拼逗号串（含 multiple 声明但无 dataSource 的边缘字段），空数组移除', () => {
    const withOptions = field('RoleIds', {
      typeName: 'String',
      itemType: 'multipleSelect',
      dataSource: { '1': '管理员', '2': '运营' },
    });
    const metaOnly = field('Ids', { typeName: 'String', multiple: true });
    expect(buildSearchParams([withOptions, metaOnly], { RoleIds: ['1', '2'], Ids: [] })).toEqual({
      RoleIds: '1,2',
    });
  });

  it('布尔 false 与关键字都保留，空串忽略', () => {
    const fields = [
      field('Enable', { typeName: 'Boolean' }),
      field('Name'),
      field('q', { kind: 'keyword' }),
    ];
    expect(buildSearchParams(fields, { Enable: false, Name: '', q: 'stone' })).toEqual({
      Enable: false,
      q: 'stone',
    });
  });

  it('分类拆分与锁定键可识别关联/区间参数', () => {
    const fields = [
      field('q', { kind: 'keyword' }),
      field('Score', { typeName: 'Int32' }),
      field('dtStart', { typeName: 'DateTime', kind: 'range', end: 'dtEnd' }),
    ];
    const groups = splitSearchFields(fields);
    expect(groups.keyword?.field.name).toBe('q');
    expect(groups.normals).toHaveLength(1);
    expect(groups.ranges).toHaveLength(1);
    const meta = { name: 'Score', typeName: 'Int32' } as FieldMeta;
    expect(searchLockKeys(meta, 'numberRange')).toEqual(['score_min', 'score_max']);
    expect(searchLockKeys(meta, 'datetimeRange')).toContain('dtstart');
  });
});
