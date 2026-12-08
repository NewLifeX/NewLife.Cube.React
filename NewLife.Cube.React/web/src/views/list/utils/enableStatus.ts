/**
 * 启用状态字段识别
 *
 * 行的启用/停用只能针对真正的布尔 `Enable` 字段，避免把 `EnableXXX` 或整数同名字段误当开关。
 */
import type { FieldMapping } from '@newlifex/cube';
import { toFieldMeta } from '@/types/field';

/** 是否布尔 `Enable` 字段（字段名不区分大小写） */
export function isEnableField(field: FieldMapping): boolean {
  const meta = toFieldMeta(field.field);
  return meta.name.toLowerCase() === 'enable' && /^(bool|boolean)$/i.test(meta.typeName);
}

/** 从列表字段中找启用状态字段名；不存在返回 undefined */
export function findEnableField(fields: FieldMapping[]): string | undefined {
  const hit = fields.find(isEnableField);
  return hit ? toFieldMeta(hit.field).name : undefined;
}

/** 行值是否视为启用（兼容 true/'true'/1） */
export function isEnabledValue(v: unknown): boolean {
  return v === true || v === 'true' || v === 1;
}
