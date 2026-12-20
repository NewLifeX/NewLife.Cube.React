/**
 * 多标签 Store（对齐最新 Vue 皮肤 stores/tabs.ts，B-05）
 *
 * - 标签按 path + query 识别，不同筛选条件可以并存；hash 不参与身份
 * - `sessionStorage` 会话恢复：刷新浏览器后恢复已打开标签、完整地址与激活项
 * - 刷新当前标签：按标签 id 记录刷新计数，根布局据此重建页面内容（不整页刷新）
 */
import { create } from 'zustand';

export interface TabItem {
  /** 唯一标识：路径 + query（hash 不参与） */
  id: string;
  /** 路由路径（不含 query 与 hash） */
  path: string;
  /** 完整地址（含 query/hash），点击标签时用于恢复筛选上下文 */
  fullPath: string;
  /** query 串（含开头 ?，无则为空） */
  query?: string;
  /** 标题 */
  title: string;
  /** 是否可关闭 */
  closable: boolean;
  /** 是否固定（首页） */
  fixed?: boolean;
}

/** 新增标签的输入：id/fullPath 可省略，省略时按 path 兼容旧调用 */
export interface AddTabInput {
  id?: string;
  path: string;
  fullPath?: string;
  title: string;
  closable: boolean;
  fixed?: boolean;
}

/** 会话存储键 */
export const TABS_STORAGE_KEY = 'cube-tabs';

interface PersistedTabs {
  tabs: TabItem[];
  activeId: string;
}

/** 由路径与完整地址生成标签 id；query 不同视为不同标签，hash 不参与 */
export function buildTabId(path: string, fullPath: string): string {
  const pathOnly = path.split(/[?#]/)[0] || '/';
  const queryIndex = fullPath.indexOf('?');
  if (queryIndex < 0) return pathOnly;

  const hashIndex = fullPath.indexOf('#', queryIndex);
  const query = hashIndex >= 0 ? fullPath.slice(queryIndex, hashIndex) : fullPath.slice(queryIndex);
  return pathOnly + query;
}

/** 读取完整地址中的 query 串（含 ?，不含 hash） */
export function tabQueryOf(fullPath: string): string {
  const queryIndex = fullPath.indexOf('?');
  if (queryIndex < 0) return '';
  const hashIndex = fullPath.indexOf('#', queryIndex);
  return hashIndex >= 0 ? fullPath.slice(queryIndex, hashIndex) : fullPath.slice(queryIndex);
}

/** 归一化单个持久化标签；损坏项返回 null */
function normalizeStoredTab(raw: Partial<TabItem> | null | undefined): TabItem | null {
  if (!raw || typeof raw.path !== 'string' || !raw.path) return null;
  const path = raw.path.split(/[?#]/)[0] || '/';
  const fullPath = typeof raw.fullPath === 'string' && raw.fullPath ? raw.fullPath : raw.path;
  const fixed = raw.fixed === true;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : buildTabId(path, fullPath),
    path,
    fullPath,
    query: tabQueryOf(fullPath),
    title: String(raw.title ?? path),
    closable: raw.closable !== false && !fixed,
    fixed,
  };
}

/** 读取会话内的标签快照；损坏数据回退空，并兼容旧版 path 快照 */
function loadPersisted(): PersistedTabs {
  try {
    const raw = sessionStorage.getItem(TABS_STORAGE_KEY);
    if (!raw) return { tabs: [], activeId: '' };
    const obj = JSON.parse(raw) as Partial<PersistedTabs> & { activePath?: string };
    const tabs = Array.isArray(obj.tabs)
      ? obj.tabs.map((t) => normalizeStoredTab(t)).filter((t): t is TabItem => t !== null)
      : [];
    const oldActive = typeof obj.activeId === 'string' ? obj.activeId : obj.activePath;
    let activeId = typeof oldActive === 'string' ? oldActive : '';
    // 旧快照只记录 pathname：迁移到新 id；找不到时回退最后一个标签
    if (activeId && !tabs.some((t) => t.id === activeId)) {
      activeId = tabs.find((t) => t.path === activeId)?.id ?? tabs[tabs.length - 1]?.id ?? '';
    }
    return { tabs, activeId };
  } catch {
    return { tabs: [], activeId: '' };
  }
}

/** 写入会话快照；隐私模式失败不打断页面 */
function persist(tabs: TabItem[], activeId: string) {
  try {
    sessionStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs, activeId }));
  } catch {
    /* 忽略 */
  }
}

interface TabsState {
  tabs: TabItem[];
  /** 当前激活标签 id */
  activeId: string;
  /** 各标签的刷新计数：值变化时根布局重建该标签的页面内容 */
  refreshKeys: Record<string, number>;
  /** 添加标签（同 id 去重，标题变化时更新） */
  addTab: (tab: AddTabInput) => void;
  /** 按 id 移除标签（固定标签不可关闭） */
  removeTab: (id: string) => TabItem | undefined;
  /** 设置激活标签 */
  setActive: (id: string) => void;
  /** 关闭其他（保留固定标签与目标标签，并激活目标） */
  closeOthers: (id: string) => void;
  /** 关闭全部（保留固定标签并回首页） */
  closeAll: () => void;
  /** 刷新指定标签（默认当前激活标签） */
  refreshTab: (id?: string) => void;
  /** 批量重算标签标题（不改变标签顺序与激活项）；无新标题返回空时保持原值 */
  refreshTitles: (resolve: (tab: TabItem) => string | undefined) => void;
  /** 重置（退出登录/测试） */
  reset: () => void;
}

const initial = loadPersisted();

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: initial.tabs,
  activeId: initial.activeId,
  refreshKeys: {},

  addTab: (input) => {
    const { tabs, activeId } = get();
    const fullPath = input.fullPath || input.path;
    const path = input.path.split(/[?#]/)[0] || '/';
    const id = input.id || buildTabId(path, fullPath);
    const fixed = input.fixed === true;
    const normalized: TabItem = {
      id,
      path,
      fullPath,
      query: tabQueryOf(fullPath),
      title: input.title || path,
      closable: input.closable && !fixed,
      fixed,
    };
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx >= 0) {
      const cur = tabs[idx];
      const isFixed = cur.fixed === true || fixed;
      const nextTab: TabItem = {
        ...cur,
        path,
        fullPath,
        query: tabQueryOf(fullPath),
        title: normalized.title || cur.title,
        fixed: isFixed,
        closable: normalized.closable && !isFixed,
      };
      const changed =
        nextTab.title !== cur.title ||
        nextTab.fullPath !== cur.fullPath ||
        nextTab.closable !== cur.closable ||
        nextTab.fixed !== cur.fixed;
      if (changed || activeId !== id) {
        const next = changed ? tabs.map((t, i) => (i === idx ? nextTab : t)) : tabs;
        set({ tabs: next, activeId: id });
        persist(next, id);
      }
      return;
    }
    const next = [...tabs, normalized];
    set({ tabs: next, activeId: id });
    persist(next, id);
  },

  removeTab: (id) => {
    const { tabs, activeId } = get();
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx < 0) return undefined;
    const removed = tabs[idx];
    // 固定标签不可关闭
    if (!removed.closable || removed.fixed) return undefined;
    const next = tabs.filter((t) => t.id !== id);
    let nextActiveId = activeId;
    if (activeId === id) {
      // 与 Vue/共享包一致：优先右侧标签，没有右侧时回退左侧
      const neighbor = next[idx] ?? next[idx - 1];
      nextActiveId = neighbor?.id ?? '';
    }
    set({ tabs: next, activeId: nextActiveId });
    persist(next, nextActiveId);
    return removed;
  },

  setActive: (id) => {
    const { tabs, activeId } = get();
    if (activeId === id) return;
    set({ activeId: id });
    persist(tabs, id);
  },

  closeOthers: (id) => {
    const { tabs } = get();
    const next = tabs.filter((t) => t.id === id || t.fixed);
    set({ tabs: next, activeId: id });
    persist(next, id);
  },

  closeAll: () => {
    const { tabs } = get();
    const fixed = tabs.filter((t) => t.fixed);
    const activeId = fixed[fixed.length - 1]?.id ?? '';
    set({ tabs: fixed, activeId });
    persist(fixed, activeId);
  },

  refreshTab: (id) => {
    const target = id || get().activeId;
    if (!target) return;
    const { refreshKeys } = get();
    set({ refreshKeys: { ...refreshKeys, [target]: (refreshKeys[target] ?? 0) + 1 } });
  },

  refreshTitles: (resolve) => {
    const { tabs } = get();
    let changed = false;
    const next = tabs.map((t) => {
      const title = resolve(t)?.trim();
      if (!title || title === t.title) return t;
      changed = true;
      return { ...t, title };
    });
    if (!changed) return;
    set({ tabs: next });
    persist(next, get().activeId);
  },

  reset: () => {
    set({ tabs: [], activeId: '', refreshKeys: {} });
    try {
      sessionStorage.removeItem(TABS_STORAGE_KEY);
    } catch {
      /* 忽略 */
    }
  },
}));

export default useTabsStore;
