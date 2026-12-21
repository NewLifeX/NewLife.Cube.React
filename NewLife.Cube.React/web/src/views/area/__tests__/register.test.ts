/**
 * 地区页呈现配置测试
 *
 * 固定地区页的约定：不启用页内树；搜索用三级地区选择、层级下拉与关键字替换父级数字区间。
 */
import { describe, expect, it } from 'vitest';
import { getPagePreset } from '@newlifex/cube';
import '../register';

describe('地区页 preset', () => {
  it('关闭树形，避免分页实体按 ParentId 误拼页内层级', () => {
    expect(getPagePreset('/Cube/Area')?.treeBy).toBe(false);
  });

  it('搜索区移除父级/更新时间等无效项，追加三级地区、层级与关键字', () => {
    const search = getPagePreset('/Cube/Area')?.search;
    expect(search?.remove).toEqual(
      expect.arrayContaining(['ParentId', 'PinYin', 'JianPin', 'GeoHash', 'dtStart']),
    );

    const fields = search?.append ?? [];
    const region = fields.find((field) => field.name === 'ParentId');
    expect(region?.itemType).toBe('area3');
    expect(region?.displayName).toBeTruthy();

    const level = fields.find((field) => field.name === 'Level');
    expect(Object.keys(level?.dataSource ?? {})).toEqual(['1', '2', '3', '4']);
    expect(Object.values(level?.dataSource ?? {}).every(Boolean)).toBe(true);

    const keyword = fields.find((field) => field.name === 'Q');
    expect(keyword?.kind).toBe('keyword');
    expect(keyword?.typeName).toBe('String');
  });
});
