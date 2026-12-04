/**
 * 多标签 Store（对齐 Vue 皮肤 stores/tabs.ts，B-05）
 *
 * - 标签增删改排序
 * - `sessionStorage` 会话恢复：刷新浏览器后恢复已打开标签与激活项（同标签页内有效）
 * - 刷新当前标签：按路径记录刷新计数，根布局据此重建页面内容（不整页刷新）
 */
import { create } from 'zustand';

export interface TabItem {
  /** 路由路径 */
  path: string;
  /** 标题 */
  title: string;
  /** 是否可关闭 */
  closable: boolean;
  /** 是否固定（首页） */
  fixed?: boolean;
}

/** 会话存储键 */
export const TABS_STORAGE_KEY = 'cube-tabs';

interface PersistedTabs {
  tabs: TabItem[];
  activePath: string;
}

/** 读取会话内的标签快照；损坏数据回退空 */
function loadPersisted(): PersistedTabs {
  try {
    const raw = sessionStorage.getItem(TABS_STORAGE_KEY);
    if (!raw) return { tabs: [], activePath: '' };
    const obj = JSON.parse(raw) as Partial<PersistedTabs>;
    const tabs = Array.isArray(obj.tabs)
      ? obj.tabs
          .filter((t) => t && typeof t.path === 'string' && t.path)
          .map((t) => ({
            path: String(t.path),
            title: String(t.title ?? t.path),
            closable: t.closable !== false,
            fixed: t.fixed === true,
          }))
      : [];
    const activePath = typeof obj.activePath === 'string' ? obj.activePath : '';
    return { tabs, activePath };
  } catch {
    return { tabs: [], activePath: '' };
  }
}

/** 写入会话快照；隐私模式失败不打断页面 */
function persist(tabs: TabItem[], activePath: string) {
  try {
    sessionStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs, activePath }));
  } catch {
    /* 忽略 */
  }
}

interface TabsState {
  tabs: TabItem[];
  activePath: string;
  /** 各路径的刷新计数：值变化时根布局重建该路径的页面内容 */
  refreshKeys: Record<string, number>;
  /** 添加标签（同路径去重） */
  addTab: (tab: TabItem) => void;
  /** 移除标签（固定标签不可关闭） */
  removeTab: (path: string) => TabItem | undefined;
  /** 设置激活 */
  setActive: (path: string) => void;
  /** 关闭其他 */
  closeOthers: (path: string) => void;
  /** 关闭全部（保留固定标签） */
  closeAll: () => void;
  /** 刷新指定标签（默认当前激活标签） */
  refreshTab: (path?: string) => void;
  /** 重置（退出登录/测试） */
  reset: () => void;
}

const initial = loadPersisted();

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: initial.tabs,
  activePath: initial.activePath,
  refreshKeys: {},

  addTab: (tab) => {
    const { tabs, activePath } = get();
    const idx = tabs.findIndex((t) => t.path === tab.path);
    if (idx >= 0) {
      // 已存在：同路径去重；菜单异步加载后标题变化时更新（如动态页从"默认页面"补全为菜单名）
      const cur = tabs[idx];
      if (tab.title && tab.title !== cur.title) {
        const next = tabs.map((t, i) => (i === idx ? { ...t, title: tab.title } : t));
        set({ tabs: next, activePath: tab.path });
        persist(next, tab.path);
      } else if (activePath !== tab.path) {
        set({ activePath: tab.path });
        persist(tabs, tab.path);
      }
      return;
    }
    const next = [...tabs, { ...tab, closable: tab.closable && !tab.fixed }];
    set({ tabs: next, activePath: tab.path });
    persist(next, tab.path);
  },

  removeTab: (path) => {
    const { tabs, activePath } = get();
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx < 0) return undefined;
    const removed = tabs[idx];
    // 固定标签（首页）不可关闭
    if (removed.fixed) return undefined;
    const next = tabs.filter((t) => t.path !== path);
    let nextActive = activePath;
    if (activePath === path) {
      // 激活相邻标签
      const neighbor = next[idx - 1] ?? next[idx];
      nextActive = neighbor?.path ?? '';
    }
    set({ tabs: next, activePath: nextActive });
    persist(next, nextActive);
    return removed;
  },

  setActive: (path) => {
    const { tabs, activePath } = get();
    if (activePath === path) return;
    set({ activePath: path });
    persist(tabs, path);
  },

  closeOthers: (path) => {
    const { tabs } = get();
    const next = tabs.filter((t) => t.path === path || t.fixed);
    set({ tabs: next, activePath: path });
    persist(next, path);
  },

  closeAll: () => {
    const { tabs } = get();
    const fixed = tabs.filter((t) => t.fixed);
    const activePath = fixed[fixed.length - 1]?.path ?? '';
    set({ tabs: fixed, activePath });
    persist(fixed, activePath);
  },

  refreshTab: (path) => {
    const target = path || get().activePath;
    if (!target) return;
    const { refreshKeys } = get();
    set({ refreshKeys: { ...refreshKeys, [target]: (refreshKeys[target] ?? 0) + 1 } });
  },

  reset: () => {
    set({ tabs: [], activePath: '', refreshKeys: {} });
    try {
      sessionStorage.removeItem(TABS_STORAGE_KEY);
    } catch {
      /* 忽略 */
    }
  },
}));

export default useTabsStore;
