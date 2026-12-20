/**
 * 列表表单失败草稿（sessionStorage，对齐最新 Vue 皮肤 utils/formDraft.ts）
 *
 * 草稿按站点/实体/记录/模式隔离，只保存仍可编辑的标量或标量数组；
 * 提交前记录 revision，保存成功只清理本次提交对应的草稿，不误删之后写入的新修改。
 */

/** 单份草稿 */
export interface FormDraft {
  revision: string;
  values: Record<string, unknown>;
}

/** 草稿范围：不同实体、记录、模式互不干扰 */
export function formDraftScope(input: {
  namespace: string;
  collection: string;
  key?: number | string | null;
  mode?: 'add' | 'edit';
}): string {
  return JSON.stringify([
    input.namespace,
    input.collection,
    input.key == null || input.key === '' ? 'new' : String(input.key),
    input.mode ?? 'edit',
  ]);
}

/** 草稿存储键 */
export function formDraftKey(scope: string): string {
  return `cube-form-draft:${scope}`;
}

/** 草稿允许的单个值：字符串/有限数字/布尔/null，或这些标量的数组 */
function isValidDraftValue(value: unknown): value is null | string | number | boolean | Array<string | number | boolean | null> {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return (
    Array.isArray(value) &&
    value.length <= 256 &&
    value.every((item) => item === null || typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)))
  );
}

/** 过滤出允许写入草稿的字段值；保留 0/false/空数组的既有类型，不保存 undefined */
export function pickDraftValues(
  values: Record<string, unknown>,
  fields: Array<{ name: string; readOnly?: boolean; mapField?: string }>,
): Record<string, unknown> {
  const allowed = new Set(
    fields.filter((field) => !field.readOnly || !!field.mapField).map((field) => field.mapField || field.name),
  );
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!allowed.has(key) || value === undefined || !isValidDraftValue(value)) continue;
    result[key] = value;
  }
  return result;
}

/** 读取并过滤损坏字段；没有可用值时返回 null */
export function readDraft(storage: Pick<Storage, 'getItem'>, scope: string): FormDraft | null {
  try {
    const parsed = JSON.parse(storage.getItem(formDraftKey(scope)) ?? 'null') as Partial<FormDraft> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.values || typeof parsed.values !== 'object' || Array.isArray(parsed.values)) {
      return null;
    }
    const entries = Object.entries(parsed.values);
    if (entries.length > 128 || entries.some(([key]) => key === '__proto__' || key === 'constructor' || key === 'prototype')) {
      return null;
    }
    const values: Record<string, unknown> = {};
    for (const [key, value] of entries) {
      if (isValidDraftValue(value)) values[key] = value;
    }
    return Object.keys(values).length
      ? { revision: typeof parsed.revision === 'string' ? parsed.revision : '', values }
      : null;
  } catch {
    return null;
  }
}

/** 写入新 revision 的草稿；存储不可用时返回 null */
export function writeDraft(
  storage: Pick<Storage, 'setItem'>,
  scope: string,
  values: Record<string, unknown>,
): FormDraft | null {
  const draft: FormDraft = {
    revision: `${Date.now()}:${Math.random().toString(36).slice(2)}`,
    values: { ...values },
  };
  try {
    storage.setItem(formDraftKey(scope), JSON.stringify(draft));
    return draft;
  } catch {
    return null;
  }
}

/** 仅当当前草稿仍是本次提交的 revision 时清理，避免误删保存期间的新草稿 */
export function removeSavedDraft(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  scope: string,
  revision: string,
): boolean {
  try {
    const current = readDraft(storage, scope);
    if (!current || current.revision !== revision) return false;
    storage.removeItem(formDraftKey(scope));
    return true;
  } catch {
    return false;
  }
}

/** 明确取消时清除全部草稿 */
export function removeDraft(storage: Pick<Storage, 'removeItem'>, scope: string): void {
  try {
    storage.removeItem(formDraftKey(scope));
  } catch {
    // 浏览器禁用存储不影响继续编辑
  }
}
