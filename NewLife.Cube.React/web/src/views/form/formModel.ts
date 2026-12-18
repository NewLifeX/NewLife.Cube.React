import type { PagePreset } from '@newlifex/cube';
import type { FieldMeta } from '@/types/field';

/** 从表单模型抽取出编辑请求体；与新增共用字段元数据，不假设实体名。 */
export function buildEntityPatch(
  fields: FieldMeta[],
  model: Record<string, unknown>,
  original: Record<string, unknown>,
  values: Record<string, unknown> | undefined,
  preset: PagePreset['form'] | null | undefined,
) {
  const patch: Record<string, unknown> = {};
  const currentValues = values ?? model;
  for (const field of fields) {
    if (field.primaryKey) continue;
    const key = field.mapField || field.name;
    if ((field.readOnly && !field.mapField) || !Object.prototype.hasOwnProperty.call(model, key)) continue;
    if ([key, field.name].some((name) => preset?.patch?.[name]?.visibleWhen?.(currentValues) === false)) continue;
    const next = model[key];
    const sameKey = Object.keys(original).find((name) => name.toLowerCase() === key.toLowerCase());
    const current = original[sameKey ?? key];
    if (JSON.stringify(next) !== JSON.stringify(current)) patch[key] = next;
  }
  return patch;
}
