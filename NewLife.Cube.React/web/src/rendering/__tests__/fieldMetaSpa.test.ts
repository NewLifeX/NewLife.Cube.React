/**
 * 新增字段元数据归一（SPA-20r / SPA-21s）
 *
 * 覆盖：mapProvider 大小写容错、无实体名视为未下发、minWidth/columnMaxWidth 正数归一。
 */
import { describe, expect, it } from 'vitest';
import { toFieldMeta, toMapProvider } from '@/types/field';
import type { DataField } from '@newlifex/cube';

/** 构造后端字段元数据（允许塞未声明的新字段） */
function field(partial: Record<string, unknown>): DataField {
  return { name: 'F', typeName: 'String', ...partial } as unknown as DataField;
}

describe('字段元数据扩展（SPA-20r / SPA-21s）', () => {
  it('mapProvider 大小写容错读取，缺失实体名时不视为下发', () => {
    expect(toMapProvider({ Entity: 'Tenant', Key: 'Id', Display: 'Name', Table: 'Tenant' })).toEqual({
      entity: 'Tenant',
      key: 'Id',
      display: 'Name',
      table: 'Tenant',
    });
    expect(toMapProvider({ entity: 'User' })).toEqual({ entity: 'User', key: undefined, display: undefined, table: undefined });
    expect(toMapProvider({ key: 'Id' })).toBeUndefined();
    expect(toMapProvider(null)).toBeUndefined();
    expect(toMapProvider([])).toBeUndefined();
  });

  it('toFieldMeta 透传 mapProvider / minWidth / columnMaxWidth', () => {
    const meta = toFieldMeta(
      field({
        name: 'TenantId',
        typeName: 'Int32',
        mapField: 'TenantId',
        mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name' },
        minWidth: '120',
        columnMaxWidth: 260,
      }),
    );
    expect(meta.mapProvider?.entity).toBe('Tenant');
    expect(meta.minWidth).toBe(120);
    expect(meta.columnMaxWidth).toBe(260);
  });

  it('非法列宽（0/负数/非数字）视为未声明', () => {
    expect(toFieldMeta(field({ minWidth: 0, columnMaxWidth: -5 })).minWidth).toBeUndefined();
    expect(toFieldMeta(field({ maxWidth: 'abc' })).columnMaxWidth).toBeUndefined();
  });
});
