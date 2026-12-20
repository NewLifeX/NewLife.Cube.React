/**
 * 列表搜索参数归一（对齐最新 Vue 皮肤 CubeTable）
 *
 * - 数值/时间范围 → `${name}_min` / `${name}_max`
 * - `kind=range` 区间 → 起止两参（如 dtStart/dtEnd）
 * - 日期时间区间 → `${name}` 数组
 * - 多选 → 逗号串；空值跳过但保留 0/false
 */
import type { FieldMapping } from '@newlifex/cube';
import type { FieldMeta, SearchControlType } from '@/types/field';
import { toFieldMeta } from '@/types/field';
import { resolveSearchControl } from '@/utils/fieldControl';

/** 搜索字段分组：keyword 关键字、range 区间、normals 普通条件 */
export interface SearchFieldGroups {
  keyword?: FieldMapping;
  ranges: FieldMapping[];
  normals: FieldMapping[];
}

/** 按 /meta 的 kind 拆分搜索项；组内保持原顺序 */
export function splitSearchFields(fields: FieldMapping[]): SearchFieldGroups {
  const groups: SearchFieldGroups = { ranges: [], normals: [] };
  for (const fm of fields) {
    const kind = toFieldMeta(fm.field).kind;
    if (kind === 'keyword') groups.keyword = fm;
    else if (kind === 'range') groups.ranges.push(fm);
    else groups.normals.push(fm);
  }
  return groups;
}

/** kind=range 区间项控件：时间类用日期时间区间，其余用数值区间 */
export function resolveSearchRangeControl(meta: FieldMeta): SearchControlType {
  return meta.typeName === 'DateTime' ? 'datetimeRange' : 'numberRange';
}

/** 空值判定：0 与 false 是有效查询值，不能被丢掉 */
function isEmpty(value: unknown) {
  return value === '' || value === null || value === undefined;
}

/** 构造某个普通/区间查询项的提交参数 */
function appendSearchParam(
  params: Record<string, unknown>,
  fm: FieldMapping,
  value: unknown,
  kindRange: boolean,
): void {
  const meta = toFieldMeta(fm.field);
  const name = meta.name;
  const control = kindRange ? resolveSearchRangeControl(meta) : resolveSearchControl(meta);

  if (kindRange) {
    if (!Array.isArray(value)) return;
    const [start, end] = value as unknown[];
    if (!isEmpty(start)) params[name] = start;
    const endKey = meta.end || `${name}End`;
    if (!isEmpty(end)) params[endKey] = end;
    return;
  }

  if (control === 'dateRange' || control === 'datetimeRange') {
    if (!Array.isArray(value)) return;
    const nonNull = (value as unknown[]).filter((item) => !isEmpty(item));
    if (nonNull.length) params[name] = nonNull;
    return;
  }

  if (control === 'numberRange' || control === 'timeRange') {
    if (!Array.isArray(value)) return;
    const [min, max] = value as unknown[];
    if (!isEmpty(min)) params[`${name}_min`] = min;
    if (!isEmpty(max)) params[`${name}_max`] = max;
    return;
  }

  if (Array.isArray(value)) {
    const nonNull = (value as unknown[]).filter((item) => !isEmpty(item));
    if (!nonNull.length) return;
    const multiple =
      control === 'lovMulti' ||
      meta.multiple === true ||
      /multipleselect|checkbox/i.test(String(meta.itemType ?? ''));
    params[name] = multiple ? nonNull.map(String).join(',') : nonNull;
    return;
  }

  if (!isEmpty(value)) params[name] = value;
}

/**
 * 把搜索表单值转换为请求参数。
 *
 * @param fields 搜索字段元数据
 * @param formData 表单值
 * @returns 清理后的查询参数
 */
export function buildSearchParams(
  fields: FieldMapping[],
  formData: Record<string, unknown>,
): Record<string, unknown> {
  const groups = splitSearchFields(fields);
  const params: Record<string, unknown> = {};
  for (const fm of groups.normals) {
    appendSearchParam(params, fm, formData[toFieldMeta(fm.field).name], false);
  }
  for (const fm of groups.ranges) {
    appendSearchParam(params, fm, formData[toFieldMeta(fm.field).name], true);
  }
  if (groups.keyword) {
    const name = toFieldMeta(groups.keyword.field).name;
    const value = formData[name];
    if (!isEmpty(value)) params[name] = value;
  }
  return params;
}

/**
 * 返回某查询项在 URL 中可能使用的锁定键（全部小写）。
 *
 * @param meta 字段元数据
 * @param control 渲染出的控件
 * @param range 是否 kind=range 区间项
 * @returns 小写键列表
 */
export function searchLockKeys(meta: FieldMeta, control: SearchControlType, range = false): string[] {
  const name = meta.name.toLowerCase();
  if (range) return [name, (meta.end || `${meta.name}End`).toLowerCase()];
  if (control === 'numberRange' || control === 'timeRange') {
    return [`${name}_min`, `${name}_max`];
  }
  if (control === 'dateRange' || control === 'datetimeRange') {
    return [name, 'dtstart', 'dtend', `${name}start`, `${name}end`];
  }
  return [name];
}
