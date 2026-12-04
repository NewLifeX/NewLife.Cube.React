/**
 * 字段级错误就地提示测试（D-04）
 */
import { describe, expect, it, vi } from 'vitest';
import type { FormInstance } from 'antd';
import { applyFieldErrors } from '@/utils/formErrors';
import type { FieldMeta } from '@/types/field';

/** 构造字段元数据 */
function meta(name: string): FieldMeta {
  return { name, typeName: 'String' };
}

describe('applyFieldErrors', () => {
  it('字段名大小写不敏感匹配并写入表单', () => {
    const setFields = vi.fn();
    const form = { setFields } as unknown as FormInstance;
    const count = applyFieldErrors(form, [meta('Name'), meta('Code')], [
      { field: 'name', message: '名称不能为空' },
      { field: 'UNKNOWN', message: '未知字段' },
    ]);
    expect(count).toBe(1);
    expect(setFields).toHaveBeenCalledWith([{ name: 'Name', errors: ['名称不能为空'] }]);
  });

  it('同一字段多个错误合并', () => {
    const setFields = vi.fn();
    const form = { setFields } as unknown as FormInstance;
    applyFieldErrors(form, [meta('Name')], [
      { field: 'Name', message: 'A' },
      { field: 'Name', message: 'B' },
    ]);
    expect(setFields).toHaveBeenCalledWith([{ name: 'Name', errors: ['A', 'B'] }]);
  });

  it('空错误不触发写入', () => {
    const setFields = vi.fn();
    const form = { setFields } as unknown as FormInstance;
    expect(applyFieldErrors(form, [meta('Name')], [])).toBe(0);
    expect(setFields).not.toHaveBeenCalled();
  });
});
