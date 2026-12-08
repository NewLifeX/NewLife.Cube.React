/**
 * 新增表单查询参数预填（SPA-63r）
 *
 * 覆盖：tenantId 预填、大小写不敏感匹配、默认值优先、布尔/多选转换、无关参数忽略。
 */
import { describe, expect, it } from 'vitest';
import type { FieldPresetPatch } from '@newlifex/cube';
import { mapUrlParamsToFormDefaults, mapUrlParamsToSearchValues } from '../fieldControl';
import type { FieldMeta } from '@/types/field';

/** 构造字段 */
function meta(partial: Partial<FieldMeta>): FieldMeta {
  return { name: 'Field', typeName: 'String', ...partial };
}

describe('mapUrlParamsToFormDefaults 查询参数预填', () => {
  it('租户关系新增：?tenantId=5 预填 TenantId，大小写不敏感', () => {
    const fields = [meta({ name: 'TenantId', typeName: 'Int32' }), meta({ name: 'UserId', typeName: 'Int32' })];
    expect(mapUrlParamsToFormDefaults({ tenantId: '5' }, fields)).toEqual({ TenantId: '5' });
    expect(mapUrlParamsToFormDefaults({ TenantID: '7', userId: '9' }, fields)).toEqual({ TenantId: '7', UserId: '9' });
  });

  it('preset 默认值优先，不被查询参数覆盖', () => {
    const fields = [meta({ name: 'TenantId', typeName: 'Int32' })];
    const patch = { TenantId: { defaultValue: 1 } as FieldPresetPatch };
    expect(mapUrlParamsToFormDefaults({ tenantId: '5' }, fields, patch)).toEqual({});
  });

  it('布尔与多选参数按表单控件类型转换', () => {
    const fields = [meta({ name: 'Enable', typeName: 'Boolean' }), meta({ name: 'RoleIds', typeName: 'String', multiple: true })];
    expect(mapUrlParamsToFormDefaults({ Enable: 'false', RoleIds: '1,2,3' }, fields)).toEqual({
      Enable: false,
      RoleIds: ['1', '2', '3'],
    });
  });

  it('忽略空值、主键与表单中不存在的参数', () => {
    const fields = [meta({ name: 'Name' }), meta({ name: 'Id', typeName: 'Int32', primaryKey: true })];
    expect(mapUrlParamsToFormDefaults({ Name: '', Id: '3', Other: 'x' }, fields)).toEqual({});
    expect(mapUrlParamsToFormDefaults(undefined, fields)).toEqual({});
  });
});

describe('mapUrlParamsToSearchValues 与预填互不干扰', () => {
  it('搜索回显仍按搜索控件规则映射（布尔 success → Success）', () => {
    const fields = [meta({ name: 'Success', typeName: 'Boolean' })];
    expect(mapUrlParamsToSearchValues({ success: 'false' }, fields)).toEqual({ Success: false });
  });
});
