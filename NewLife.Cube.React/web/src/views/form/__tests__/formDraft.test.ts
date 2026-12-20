/**
 * 列表表单失败草稿：范围隔离、类型校验与 revision 清理。
 */
import { describe, expect, it } from 'vitest';
import {
  formDraftScope,
  pickDraftValues,
  readDraft,
  removeDraft,
  removeSavedDraft,
  writeDraft,
} from '@/views/form/formDraft';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('formDraft', () => {
  it('按站点/实体/记录/模式隔离', () => {
    expect(formDraftScope({ namespace: 'site', collection: '/Admin/User', key: '1', mode: 'edit' })).not.toBe(
      formDraftScope({ namespace: 'site', collection: '/Admin/User', key: '2', mode: 'edit' }),
    );
    expect(formDraftScope({ namespace: 'site', collection: '/Admin/User', mode: 'add' })).toContain('"new"');
  });

  it('只保存可编辑字段，保留 0/false/数组，忽略只读与非法值', () => {
    const fields = [
      { name: 'Name' },
      { name: 'Enable' },
      { name: 'Ids' },
      { name: 'Secret', readOnly: true },
      { name: 'RoleName', mapField: 'RoleId' },
    ];
    expect(
      pickDraftValues(
        { Name: 'a', Enable: false, Count: 0, Ids: [1, '2'], Secret: 'hidden', RoleId: 9, Bad: { x: 1 } },
        fields,
      ),
    ).toEqual({ Name: 'a', Enable: false, Ids: [1, '2'], RoleId: 9 });
  });

  it('保存失败/关闭后可读取原类型，损坏项被忽略', () => {
    const storage = memoryStorage();
    const scope = formDraftScope({ namespace: 'site', collection: '/Admin/User', mode: 'add' });
    const draft = writeDraft(storage, scope, { Name: '草稿', Enable: false, Roles: ['1', '2'] });
    expect(draft).not.toBeNull();
    expect(readDraft(storage, scope)?.values).toEqual({ Name: '草稿', Enable: false, Roles: ['1', '2'] });
    storage.setItem(`cube-form-draft:${scope}`, JSON.stringify({ revision: 'x', values: { Name: 'ok', Bad: { x: 1 }, __proto__: { polluted: true } } }));
    const draft2 = readDraft(storage, scope);
    expect(draft2?.values).toEqual({ Name: 'ok' });
  });

  it('成功只清理对应 revision；晚到的新草稿保留', () => {
    const storage = memoryStorage();
    const scope = formDraftScope({ namespace: 'site', collection: '/Admin/User', key: 1, mode: 'edit' });
    const first = writeDraft(storage, scope, { Name: '第一次' })!;
    const second = writeDraft(storage, scope, { Name: '第二次' })!;
    expect(removeSavedDraft(storage, scope, first.revision)).toBe(false);
    expect(readDraft(storage, scope)?.values.Name).toBe('第二次');
    expect(removeSavedDraft(storage, scope, second.revision)).toBe(true);
    expect(readDraft(storage, scope)).toBeNull();
  });

  it('存储抛错时写入返回 null、读取安全回退、取消不抛错', () => {
    const broken = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => { throw new Error('denied'); },
    };
    expect(writeDraft(broken, 's', { Name: 'x' })).toBeNull();
    expect(readDraft(broken, 's')).toBeNull();
    expect(() => removeDraft(broken, 's')).not.toThrow();
  });
});
