/**
 * 布局 Store（B-07：左右 / 上下 / 混合三种布局，持久化到 localStorage）
 *
 * - side：左侧导航 + 顶栏（默认，对齐设计稿壳层）
 * - top：顶部横向导航，无侧栏
 * - mix：顶部一级导航 + 左侧二级导航
 *
 * 布局、主题与语言相互独立；侧栏折叠偏好使用单独的本地键。
 */
import { create } from 'zustand';

/** 布局模式 */
export type LayoutMode = 'side' | 'top' | 'mix';

export const LAYOUT_KEY = 'cube-layout-mode';
export const SIDEBAR_COLLAPSED_KEY = 'cube-sidebar-collapsed';

/** 旧值或非法值回退左右布局。 */
export function resolveLayoutMode(saved?: string | null): LayoutMode {
  if (saved === 'top' || saved === 'mix') return saved;
  return 'side';
}

/** 读取持久化布局。 */
export function readStoredLayoutMode(): LayoutMode {
  try {
    return resolveLayoutMode(localStorage.getItem(LAYOUT_KEY));
  } catch {
    return 'side';
  }
}

/** 读取桌面侧栏折叠偏好；非法值或存储不可用时回退配置默认值。 */
export function readSidebarCollapsed(defaultCollapsed: boolean): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // 隐私模式/禁用存储：使用默认折叠状态。
  }
  return defaultCollapsed;
}

/** 保存桌面侧栏折叠偏好。 */
export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
  } catch {
    // 仅本次会话生效。
  }
}

interface LayoutState {
  mode: LayoutMode;
  setMode: (mode: LayoutMode) => void;
}

export const useLayoutStore = create<LayoutState>((set) => ({
  mode: readStoredLayoutMode(),
  setMode: (mode) => {
    const next = resolveLayoutMode(mode);
    set({ mode: next });
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // 隐私模式/禁用存储：仅本次会话生效。
    }
  },
}));

export default useLayoutStore;
