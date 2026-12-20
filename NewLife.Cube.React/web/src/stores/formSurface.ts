/**
 * 列表表单打开方式（仅浏览器本地偏好）
 *
 * - drawer：右侧抽屉，保留列表上下文（默认）；
 * - modal：居中弹窗，聚焦当前表单。
 *
 * 确认框、删除二次确认不属于列表表单，不读取本偏好。
 * 存储不可用（隐私模式、配额不足、getItem/setItem 抛错）时只使用本次会话的内存值。
 * 设置中心在服务端保存成功后才调用 setAndPersist，失败时保留草稿且不改变已生效值。
 */
import { create } from 'zustand';

/** 表单打开方式 */
export type FormSurface = 'drawer' | 'modal';

/** 与 Vue 皮肤共用的 localStorage 键：同源换肤可延续用户选择 */
export const FORM_SURFACE_KEY = 'cube-form-surface';
/** 语义化别名，便于调用方按存储键用途引用 */
export const FORM_SURFACE_STORAGE_KEY = FORM_SURFACE_KEY;
/** 默认打开方式 */
export const DEFAULT_FORM_SURFACE: FormSurface = 'drawer';

/**
 * 归一打开方式：只认精确的 modal，其余（drawer、非法值、旧格式）都回退 drawer。
 */
export function normalizeFormSurface(value: unknown): FormSurface {
  return value === 'modal' ? 'modal' : 'drawer';
}

/** 从 localStorage 读取初值；存储缺失、禁用或抛错均回退默认 drawer */
function readStoredFormSurface(): FormSurface {
  if (typeof localStorage === 'undefined') return DEFAULT_FORM_SURFACE;
  try {
    return normalizeFormSurface(localStorage.getItem(FORM_SURFACE_KEY));
  } catch {
    return DEFAULT_FORM_SURFACE;
  }
}

interface FormSurfaceState {
  surface: FormSurface;
}

/** 模块级状态：所有列表表单与设置页读取同一份当前生效值 */
export const useFormSurfaceStore = create<FormSurfaceState>(() => ({
  surface: readStoredFormSurface(),
}));

/**
 * 更新当前生效值并尝试写入 localStorage。
 *
 * 即使存储不可用，内存值与订阅组件仍立即更新；返回值是归一后的实际生效值。
 */
export function setFormSurface(value: unknown): FormSurface {
  const next = normalizeFormSurface(value);
  useFormSurfaceStore.setState({ surface: next });
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(FORM_SURFACE_KEY, next);
  } catch {
    // 隐私模式或配额不足：本次会话继续使用内存值，不阻断调用方。
  }
  return next;
}

/**
 * 保存成功后落盘并生效。
 *
 * 与 setFormSurface 同语义；设置页使用本名强调“服务端 PUT 成功后才调用”。
 */
export function setAndPersist(value: unknown): FormSurface {
  return setFormSurface(value);
}

/** 读取当前生效值（非组件代码/事件处理中使用） */
export function getFormSurface(): FormSurface {
  return useFormSurfaceStore.getState().surface;
}

/**
 * 订阅当前表单打开方式。
 *
 * @returns 当前生效的 'drawer' | 'modal'
 */
export function useFormSurface(): FormSurface {
  return useFormSurfaceStore((state) => state.surface);
}
