/**
 * 布局 Store（B-07：左右 / 上下 / 混合三种布局，持久化到 localStorage）
 *
 * - side：左侧导航 + 顶栏（默认，对齐设计稿壳层）
 * - top：顶部横向导航，无侧栏
 * - mix：顶部一级导航 + 左侧二级导航
 *
 * 与主题（明暗）、语言切换相互独立；三者共同构成皮肤偏好。
 */
import { create } from 'zustand';

/** 布局模式 */
export type LayoutMode = 'side' | 'top' | 'mix';

const LAYOUT_KEY = 'cube-layout-mode';

/** 读取持久化布局；非法值回退 side */
function loadLayout(): LayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === 'side' || saved === 'top' || saved === 'mix') return saved;
  } catch {
    // 隐私模式/禁用存储：使用默认布局
  }
  return 'side';
}

interface LayoutState {
  mode: LayoutMode;
  setMode: (mode: LayoutMode) => void;
}

export const useLayoutStore = create<LayoutState>((set) => ({
  mode: loadLayout(),
  setMode: (mode) => {
    set({ mode });
    try {
      localStorage.setItem(LAYOUT_KEY, mode);
    } catch {
      /* 仅本次生效 */
    }
  },
}));

export default useLayoutStore;
