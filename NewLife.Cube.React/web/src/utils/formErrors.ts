/**
 * 字段级错误 → antd 表单就地提示（D-04）
 *
 * 后端 fieldErrors 的字段名大小写可能与表单字段名不一致（如 `Name` vs `name`），
 * 统一按大小写不敏感匹配后 `form.setFields`，错误显示在对应 Form.Item 下方。
 */
import type { FormInstance } from 'antd';
import type { FieldError } from '@newlifex/cube';
import type { FieldMeta } from '@/types/field';
import { mapValueKey } from '@/utils/fieldControl';

/**
 * 把字段级错误写到表单对应字段
 *
 * @param form antd 表单实例
 * @param metas 表单字段元数据（用于大小写不敏感匹配）
 * @param errors 后端字段级错误
 * @returns 成功定位到字段的错误数
 */
export function applyFieldErrors(form: FormInstance, metas: FieldMeta[], errors: FieldError[] | null | undefined): number {
  if (!errors?.length) return 0;
  const byName = new Map<string, string>();
  for (const meta of metas) byName.set(meta.name.toLowerCase(), mapValueKey(meta));

  const fields: { name: string; errors: string[] }[] = [];
  const merged = new Map<string, string[]>();
  for (const err of errors) {
    const key = (err.field || '').toLowerCase();
    const name = byName.get(key);
    if (!name) continue;
    const list = merged.get(name) ?? [];
    list.push(err.message || '');
    merged.set(name, list);
  }
  for (const [name, messages] of merged) fields.push({ name, errors: messages.filter(Boolean) });

  if (fields.length) form.setFields(fields);
  return fields.length;
}

export default applyFieldErrors;
