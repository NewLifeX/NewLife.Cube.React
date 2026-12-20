/**
 * 工作台卡片布局草稿 Hook
 *
 * - `layout` 是当前草稿；`savedLayout` 是最近一次读取或保存成功的快照；
 * - 拖动、隐藏、恢复只改草稿，显式保存成功后才更新已保存快照；
 * - 保存/恢复默认失败时保留草稿并暴露 `error`，可 `retry`；`cancel` 回滚到已保存快照；
 * - 读取布局的迟到响应不会覆盖用户已经动过的草稿。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WidgetLayout, WidgetLayoutMap } from '@newlifex/cube';

/** 布局读写依赖（与共享 `createWidgetLayoutLoader` 返回结构一致） */
export interface WorkbenchLayoutLoader {
  load(): Promise<WidgetLayoutMap>;
  save(layout: WidgetLayoutMap): Promise<boolean>;
  reset(): Promise<boolean>;
}

/** 失败的操作类型 */
export type WorkbenchLayoutErrorAction = 'save' | 'reset';

/** 可见的布局失败状态 */
export interface WorkbenchLayoutError {
  /** 失败的动作 */
  action: WorkbenchLayoutErrorAction;
  /** 兜底提示文案 */
  message: string;
}

/** 布局保存失败提示（本地消息，不改词表） */
export const LAYOUT_SAVE_FAILED = '布局保存失败，修改尚未保存，可重试或取消修改。';
/** 恢复默认布局失败提示（本地消息，不改词表） */
export const LAYOUT_RESET_FAILED = '恢复默认布局失败，当前布局未改变，请重试。';

export interface UseWorkbenchLayoutResult {
  /** 当前草稿布局 */
  layout: WidgetLayoutMap;
  /** 最近一次读取或保存成功的布局快照 */
  savedLayout: WidgetLayoutMap;
  /** 草稿是否与已保存快照不同 */
  dirty: boolean;
  /** 是否正在保存或恢复默认 */
  saving: boolean;
  /** 正在执行的动作（保存/恢复默认），空闲时为 null */
  pendingAction: WorkbenchLayoutErrorAction | null;
  /** 初始布局是否已读取完成（成功或失败回退默认） */
  ready: boolean;
  /** 最近一次保存/恢复默认的失败状态 */
  error: WorkbenchLayoutError | null;
  /** 修改草稿（保存中忽略；修改会清掉旧的失败提示） */
  setLayout: (next: WidgetLayoutMap) => void;
  /** 保存草稿：成功更新已保存快照；失败保留草稿并记录 error */
  save: () => Promise<boolean>;
  /** 放弃修改：回滚草稿到已保存快照，不发请求 */
  cancel: () => void;
  /** 恢复默认布局：调用后端重置，成功才清空草稿与快照 */
  reset: () => Promise<boolean>;
  /** 重试最近一次失败的动作 */
  retry: () => Promise<boolean>;
}

/** 深拷贝一层布局项，避免草稿与已保存快照共享条目对象 */
export function cloneLayout(layout?: WidgetLayoutMap | null): WidgetLayoutMap {
  const rs: WidgetLayoutMap = {};
  for (const [key, item] of Object.entries(layout ?? {})) {
    if (item && typeof item === 'object') rs[key] = { ...(item as WidgetLayout) };
  }
  return rs;
}

/**
 * 布局指纹：键排序后只取有效字段，忽略对象键顺序与 `hide: false`/缺省的差异
 *
 * @param layout 布局字典
 * @returns 可直接比较的稳定字符串
 */
export function layoutFingerprint(layout?: WidgetLayoutMap | null): string {
  const source = layout ?? {};
  return JSON.stringify(
    Object.keys(source)
      .sort()
      .map((key) => {
        const item = source[key] ?? {};
        const sort = typeof item.sort === 'number' && Number.isFinite(item.sort) ? item.sort : null;
        return [key, sort, Boolean(item.hide)];
      }),
  );
}

/**
 * 比较两份布局是否等价
 *
 * @param a 布局 A
 * @param b 布局 B
 * @returns 是否等价
 */
export function layoutsEqual(a?: WidgetLayoutMap | null, b?: WidgetLayoutMap | null): boolean {
  return layoutFingerprint(a) === layoutFingerprint(b);
}

/**
 * 管理布局的草稿、保存、取消与恢复默认
 *
 * @param loader 布局读写 loader（建议由调用方 useMemo 保持稳定引用）
 * @returns 草稿布局及操作
 */
export function useWorkbenchLayout(loader: WorkbenchLayoutLoader): UseWorkbenchLayoutResult {
  const [layout, setLayoutState] = useState<WidgetLayoutMap>({});
  const [savedLayout, setSavedState] = useState<WidgetLayoutMap>({});
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState<WorkbenchLayoutErrorAction | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<WorkbenchLayoutError | null>(null);
  const layoutRef = useRef<WidgetLayoutMap>({});
  const savedRef = useRef<WidgetLayoutMap>({});
  const errorRef = useRef<WorkbenchLayoutError | null>(null);
  const savingRef = useRef(false);
  const touchedRef = useRef(false);
  const aliveRef = useRef(true);
  errorRef.current = error;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const putDraft = useCallback((next: WidgetLayoutMap) => {
    const copy = cloneLayout(next);
    layoutRef.current = copy;
    setLayoutState(copy);
  }, []);

  const putSaved = useCallback((next: WidgetLayoutMap) => {
    const copy = cloneLayout(next);
    savedRef.current = copy;
    setSavedState(copy);
  }, []);

  // 初次读取布局：用户已动过草稿时忽略迟到响应
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await loader.load();
        if (cancelled || !aliveRef.current || touchedRef.current) return;
        const normalized = cloneLayout(raw);
        putSaved(normalized);
        putDraft(normalized);
      } catch {
        // 布局读取失败按默认顺序渲染，不打断工作台主流程
      } finally {
        if (!cancelled && aliveRef.current) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loader, putDraft, putSaved]);

  const setLayout = useCallback(
    (next: WidgetLayoutMap) => {
      if (savingRef.current) return;
      touchedRef.current = true;
      putDraft(next);
      setError(null);
    },
    [putDraft],
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (savingRef.current) return false;
    const snapshot = cloneLayout(layoutRef.current);
    if (layoutsEqual(savedRef.current, snapshot)) {
      setError(null);
      return true;
    }
    touchedRef.current = true;
    savingRef.current = true;
    setSaving(true);
    setPendingAction('save');
    setError(null);
    try {
      const ok = await loader.save(snapshot);
      if (ok) {
        if (aliveRef.current) {
          putSaved(snapshot);
          setError(null);
        }
        return true;
      }
      if (aliveRef.current) setError({ action: 'save', message: LAYOUT_SAVE_FAILED });
      return false;
    } catch {
      if (aliveRef.current) setError({ action: 'save', message: LAYOUT_SAVE_FAILED });
      return false;
    } finally {
      savingRef.current = false;
      if (aliveRef.current) {
        setSaving(false);
        setPendingAction(null);
      }
    }
  }, [loader, putSaved]);

  const cancel = useCallback(() => {
    if (savingRef.current) return;
    touchedRef.current = true;
    putDraft(savedRef.current);
    setError(null);
  }, [putDraft]);

  const reset = useCallback(async (): Promise<boolean> => {
    if (savingRef.current) return false;
    touchedRef.current = true;
    savingRef.current = true;
    setSaving(true);
    setPendingAction('reset');
    setError(null);
    try {
      const ok = await loader.reset();
      if (ok) {
        if (aliveRef.current) {
          putSaved({});
          putDraft({});
          setError(null);
        }
        return true;
      }
      if (aliveRef.current) setError({ action: 'reset', message: LAYOUT_RESET_FAILED });
      return false;
    } catch {
      if (aliveRef.current) setError({ action: 'reset', message: LAYOUT_RESET_FAILED });
      return false;
    } finally {
      savingRef.current = false;
      if (aliveRef.current) {
        setSaving(false);
        setPendingAction(null);
      }
    }
  }, [loader, putDraft, putSaved]);

  const retry = useCallback(async (): Promise<boolean> => {
    const action = errorRef.current?.action;
    if (action === 'reset') return reset();
    if (action === 'save') return save();
    return false;
  }, [reset, save]);

  const dirty = useMemo(() => !layoutsEqual(savedLayout, layout), [savedLayout, layout]);

  return { layout, savedLayout, dirty, saving, pendingAction, ready, error, setLayout, save, cancel, reset, retry };
}

export default useWorkbenchLayout;
