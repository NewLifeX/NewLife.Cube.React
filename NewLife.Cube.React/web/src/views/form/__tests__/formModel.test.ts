import { describe, expect, it } from 'vitest';
import { buildEntityPatch } from '../formModel';
import { draftStorageKey, restoreVisibleFields, serializeVisibleFields } from '../useFormPageDraft';
import { normalizeResourcePath, resolvedRowKey } from '@/views/list/utils/pendingChanges';

describe('表单草稿与增量提交', () => {
  it('新增和不同记录共用资源时仍使用各自独立的草稿键', () => {
    expect(draftStorageKey('/Admin/Note', undefined)).not.toBe(draftStorageKey('/admin/note/', '1'));
    expect(draftStorageKey('/Admin/Note', '1')).not.toBe(draftStorageKey('/Admin/Note', '2'));
  });

  it('忽略映射键只读标记，已隐藏的关联键不进入提交', () => {
    const mapped = [{ name: 'RoleName', readOnly: true, mapField: 'RoleId' }, { name: 'Name' }];
    const model = { RoleName: '管理员', RoleId: 9, Name: '新' };
    const original = { RoleId: 8, Name: '旧' };
    expect(
      buildEntityPatch(mapped as never, model, original, undefined, { patch: { RoleId: { visibleWhen: () => false } } }),
    ).toEqual({ Name: '新' });
    expect(buildEntityPatch(mapped as never, model, original, undefined, undefined)).toEqual({ RoleId: 9, Name: '新' });
  });

  it('按资源和记录隔离草稿，忽略路径大小写与尾斜杠', () => {
    expect(draftStorageKey('/Admin/Note/', '7')).toBe('cube-form-draft:admin/note:edit:7');
    expect(draftStorageKey('admin/note', null)).toBe('cube-form-draft:admin/note:add');
    expect(normalizeResourcePath('/Admin/Note/')).toBe('admin/note');
    expect(resolvedRowKey({ ID: 7 })).toBe('7');
    expect(resolvedRowKey({ id: null })).toBeNull();
  });
  it('隔离新增记录并清除隐藏和只读提交字段，保留映射字段的草稿值', () => {
    expect(draftStorageKey('/Admin/Note', '8')).not.toBe(draftStorageKey('/Admin/Note', null));
    const fields = [
      { name: 'Remark', readOnly: true },
      { name: 'Name' },
      { name: 'RoleName', mapField: 'RoleId' },
      { name: 'Target', readOnly: true },
    ];
    const values = { Name: 'a', RoleId: 9, Remark: '只读', Target: '隐藏旧值' };
    const draft = serializeVisibleFields(fields, values, { patch: { Target: { visibleWhen: () => false } } });
    expect(draft).toEqual({ Name: 'a', RoleId: 9 });
    expect(restoreVisibleFields(fields, { ...draft, Remark: '只读注入' })).toEqual({ Name: 'a', RoleId: 9 });
  });
  it('增量请求不发送隐藏字段和只读字段，映射字段按关联键比较', () => {
    const fields = [
      { name: 'Name', typeName: 'String' },
      { name: 'RoleId', typeName: 'Int32' },
      { name: 'Remark', readOnly: true },
    ];
    const original = { Name: '旧', RoleId: 9 };
    const model = { Name: '新', RoleId: 9, Remark: '只读', Hidden: '旧值' };
    expect(
      buildEntityPatch(fields as never, model, original, model, { patch: { RoleId: { visibleWhen: () => false } } }),
    ).toEqual({ Name: '新' });
  });
});
