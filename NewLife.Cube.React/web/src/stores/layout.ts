/**
 * 壳层 Store：统一固定为左侧导航 + 顶栏 + 内容区。
 *
 * 旧版曾持久化 side/top/mix 三种布局；升级后不再提供切换，
 * 旧本地值（包括 top/mix）一律回落到统一壳层 side。
 * 侧栏折叠仅是本机可用性偏好，额外提供安全读写辅助。
 */
import { create } from 'zustand';

/** 固定壳层模式 */
export type LayoutMode = 'side';

export const LAYOUT_KEY = 'cube-layout-mode';
export const SIDEBAR_COLLAPSED_KEY = 'cube-sidebar-collapsed';

/** 旧 top/mix 或其他值全部回落到统一壳层。 */
export function resolveLayoutMode(_saved?: string | null): LayoutMode {
  return 'side';
}

/** 读取旧布局值；仅用于兼容迁移，不再决定渲染分支。 */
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
}

export const useLayoutStore = create<LayoutState>(() => ({
  mode: readStoredLayoutMode(),
}));

export default useLayoutStore;
