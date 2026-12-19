/** 按表单记录隔离的草稿存储；写入失败（配额或浏览器禁用）时保持当前输入。 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { PagePreset } from '@newlifex/cube';

export function draftStorageKey(resource: string, id?: unknown): string {
  const value = typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '';
  return `cube-form-draft:${resource
    .split('/')
    .filter(Boolean)
    .map((part) => part.toLowerCase())
    .join('/')}:${value ? `edit:${encodeURIComponent(value)}` : 'add'}`;
}

/** 只保留可提交的可见字段；显示名和只读值只用于预览，不写入草稿。 */
type DraftField = { name: string; mapField?: string; readOnly?: boolean };
export function serializeVisibleFields<T extends DraftField>(
  fields: T[],
  values: Record<string, unknown>,
  preset?: PagePreset['form'] | null,
) {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const name = field.mapField || field.name;
    if ((field.readOnly && !field.mapField) || !Object.prototype.hasOwnProperty.call(values, name)) continue;
    const candidates = [name, field.name].filter((key, index, list) => list.indexOf(key) === index);
    if (candidates.some((key) => preset?.patch?.[key]?.visibleWhen?.(values) === false)) continue;
    const value = values[name];
    if (value !== undefined && value !== null && value !== '') out[name] = value;
  }
  return out;
}

export function restoreVisibleFields<T extends DraftField>(fields: T[], model: Record<string, unknown>) {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const name = field.mapField || field.name;
      return !field.readOnly && Object.prototype.hasOwnProperty.call(model, name) ? [[name, model[name]]] : [];
    }),
  );
}

export function useFormPageDraft(resource: string, id?: unknown) {
  const key = draftStorageKey(resource, id);
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const read = useCallback(() => {
    try {
      const stored = localStorage.getItem(key);
      setDraft(stored ? JSON.parse(stored) : null);
    } catch {
      setDraft(null);
    }
  }, [key]);
  useEffect(() => {
    read();
  }, [read]);
  const save = useCallback(
    (model: Record<string, unknown>) => {
      try {
        localStorage.setItem(key, JSON.stringify(model));
        setDraft(model);
        return true;
      } catch {
        return false;
      }
    },
    [key],
  );
  const clear = useCallback(() => {
    try {
      localStorage.removeItem(key);
    } catch {
      // 存储不可用时不阻塞用户离开，下一次打开也不会读到本次草稿。
    }
    setDraft(null);
  }, [key]);
  return { draft, save, clear };
}

/** 表单页返回列表时保留地址栏的查询参数，并清理表单自身带来的记录标识。 */
export function useReturnToList(resource: string) {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const list = new URLSearchParams(location.search);
    list.delete('id');
    list.delete('from');
    // 表单路径（/Edit、/Add、/New）的上一级才是列表；保留列表已有的查询参数
    const target =
      location.pathname.replace(/\/+(edit|add|new|detail)\/?$/i, '').replace(/\/+$/, '') || '/';
    const query = list.toString();
    void navigate(query ? `${target}?${query}` : target);
  }, [navigate, location.pathname, location.search, resource]);
}
