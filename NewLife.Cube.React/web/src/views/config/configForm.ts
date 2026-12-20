/**
 * 设置页纯函数：对象响应解包、初值整理、快照与脏检查。
 *
 * 不依赖 React / DOM，便于单测与复用。
 */
import type { FieldMeta } from '@/types/field';
import { mapValueKey } from '@/utils/fieldControl';
import { getValueByKey } from '@/utils/url';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 从 axios 响应中取出配置对象。
 *
 * 支持 `{ data: { data: {...} } }`（带业务包体）与 `{ data: {...} }`（直接配置对象）；
 * 响应缺失、data 缺失/为 null、data 不是对象时返回 null，由调用方按“读取对象失败”处理。
 */
export function extractConfigObject(response: unknown): Record<string, unknown> | null {
  if (!isRecord(response) || !Object.prototype.hasOwnProperty.call(response, 'data')) return null;
  const body = response.data;
  if (!isRecord(body)) return null;
  if (Object.prototype.hasOwnProperty.call(body, 'data')) {
    const inner = body.data;
    return isRecord(inner) ? inner : null;
  }
  return body;
}

/** 布尔串转布尔（后端可能返回 'true'/'false' 字符串），其余值原样保留 */
export function normalizeConfigValue(value: unknown): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/**
 * 构建配置表单初值（按提交键）。
 *
 * - 映射字段按关联键回填（UserName→UserId）；
 * - 只写入服务端确实返回的键，保留 null/0/false/空串；
 * - 初值缺失的键不补默认值，供用户关联保护判断。
 */
export function buildConfigInitialValues(
  fields: FieldMeta[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const field of fields) {
    const key = mapValueKey(field);
    const value = getValueByKey(values, key);
    if (value !== undefined) normalized[key] = normalizeConfigValue(value);
  }
  return normalized;
}

/** 深拷贝设置快照，避免基线随表单对象引用被修改 */
export function cloneConfigSnapshot(model: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return JSON.parse(JSON.stringify(model ?? {})) as Record<string, unknown>;
}

/** 比较前归一：对象按键名排序、丢弃 undefined，数组保持顺序（与 Vue settings.logic 一致） */
function normalizeComparableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeComparableValue);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) sorted[key] = normalizeComparableValue(source[key]);
    }
    return sorted;
  }
  return value;
}

/** 当前编辑模型是否与已保存基线不同（用于状态、保存禁用与恢复按钮） */
export function isConfigModelDirty(
  current: Record<string, unknown> | null | undefined,
  saved: Record<string, unknown> | null | undefined,
): boolean {
  return (
    JSON.stringify(normalizeComparableValue(current ?? {})) !==
    JSON.stringify(normalizeComparableValue(saved ?? {}))
  );
}

/** `/Admin/Cube` 魔方设置页（容忍大小写与尾斜杠）；仅此页展示表单打开方式偏好 */
export function isCubeSettingsType(type: string): boolean {
  return type.replace(/\/+$/, '').toLowerCase() === '/admin/cube';
}
