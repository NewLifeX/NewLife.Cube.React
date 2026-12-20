/**
 * 多标签 Store 单元测试
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TABS_STORAGE_KEY, useTabsStore } from '@/stores/tabs';

describe('useTabsStore 多标签', () => {
  beforeEach(() => {
    useTabsStore.getState().reset();
    sessionStorage.clear();
  });

  it('添加标签：不同路径追加并激活', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: true, fixed: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs).toHaveLength(2);
    expect(tabs[1].title).toBe('用户');
    expect(activeId).toBe('/Admin/User');
  });

  it('添加标签：同路径去重，标题变化时更新', () => {
    // 菜单异步加载前先用回退标题，加载后补全为菜单名
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '默认页面', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs).toHaveLength(1);
    expect(tabs[0].title).toBe('用户');
    expect(activeId).toBe('/Admin/User');
  });

  it('添加标签：标题相同不重建标签数组', () => {
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    const before = useTabsStore.getState().tabs;
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    // 引用不变：标题未变化时不触发多余渲染
    expect(useTabsStore.getState().tabs).toBe(before);
  });

  it('同一路径不同 query 是不同标签，保留完整地址与筛选上下文', () => {
    useTabsStore.getState().addTab({
      path: '/Admin/User',
      fullPath: '/Admin/User?q=a&pageIndex=1',
      title: '用户',
      closable: true,
    });
    useTabsStore.getState().addTab({
      path: '/Admin/User',
      fullPath: '/Admin/User?q=b#top',
      title: '用户',
      closable: true,
    });
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs.map((t) => t.id)).toEqual(['/Admin/User?q=a&pageIndex=1', '/Admin/User?q=b']);
    expect(tabs[0].fullPath).toBe('/Admin/User?q=a&pageIndex=1');
    expect(tabs[1].fullPath).toBe('/Admin/User?q=b#top');
    expect(activeId).toBe('/Admin/User?q=b');
  });

  it('关闭全部：保留固定首页标签并激活首页', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Log', title: '日志', closable: true });
    useTabsStore.getState().closeAll();
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs).toHaveLength(1);
    expect(tabs[0].fixed).toBe(true);
    expect(tabs[0].path).toBe('/');
    expect(activeId).toBe('/');
  });

  it('关闭其他：保留当前标签与固定首页', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Log', title: '日志', closable: true });
    useTabsStore.getState().closeOthers('/Admin/Log');
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs.map((t) => t.path)).toEqual(['/', '/Admin/Log']);
    expect(activeId).toBe('/Admin/Log');
  });

  it('固定首页不可关闭', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    const removed = useTabsStore.getState().removeTab('/');
    expect(removed).toBeUndefined();
    expect(useTabsStore.getState().tabs).toHaveLength(1);
  });

  it('关闭激活标签：优先激活右侧相邻标签，末尾则回退左侧', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Log', title: '日志', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Role', title: '角色', closable: true });
    useTabsStore.getState().setActive('/Admin/User');
    useTabsStore.getState().removeTab('/Admin/User');
    expect(useTabsStore.getState().activeId).toBe('/Admin/Log');
    useTabsStore.getState().setActive('/Admin/Role');
    useTabsStore.getState().removeTab('/Admin/Role');
    expect(useTabsStore.getState().activeId).toBe('/Admin/Log');
  });

  it('关闭其他：目标是后台标签时保留目标并切换到目标', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Log', title: '日志', closable: true });
    useTabsStore.getState().closeOthers('/Admin/User');
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs.map((t) => t.path)).toEqual(['/', '/Admin/User']);
    expect(activeId).toBe('/Admin/User');
  });

  it('标签写入 sessionStorage 供刷新恢复（含 query 身份）', () => {
    useTabsStore.getState().addTab({ path: '/', title: '首页', closable: false, fixed: true });
    useTabsStore.getState().addTab({
      path: '/Admin/User',
      fullPath: '/Admin/User?q=stone',
      title: '用户',
      closable: true,
    });
    const saved = JSON.parse(sessionStorage.getItem(TABS_STORAGE_KEY) || '{}');
    expect(saved.tabs.map((t: { id: string }) => t.id)).toEqual(['/', '/Admin/User?q=stone']);
    expect(saved.activeId).toBe('/Admin/User?q=stone');
  });

  it('兼容旧版只有 pathname 的会话快照', async () => {
    vi.resetModules();
    sessionStorage.setItem(
      TABS_STORAGE_KEY,
      JSON.stringify({
        tabs: [{ path: '/Admin/User', title: '旧用户', closable: true }],
        activePath: '/Admin/User',
      }),
    );
    const mod = await import('@/stores/tabs');
    const state = mod.useTabsStore.getState();
    expect(state.tabs[0].id).toBe('/Admin/User');
    expect(state.tabs[0].fullPath).toBe('/Admin/User');
    expect(state.activeId).toBe('/Admin/User');
  });

  it('刷新当前标签递增刷新计数，用于重建页面内容', () => {
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '用户', closable: true });
    expect(useTabsStore.getState().refreshKeys['/Admin/User']).toBeUndefined();
    useTabsStore.getState().refreshTab();
    useTabsStore.getState().refreshTab('/Admin/User');
    expect(useTabsStore.getState().refreshKeys['/Admin/User']).toBe(2);
  });

  it('刷新全部标题不改变激活项与顺序', () => {
    useTabsStore.getState().addTab({ path: '/Admin/User', title: '默认页面', closable: true });
    useTabsStore.getState().addTab({ path: '/Admin/Log', title: '旧日志', closable: true });
    useTabsStore.getState().refreshTitles((tab) =>
      tab.path === '/Admin/User' ? '用户管理' : tab.path === '/Admin/Log' ? '操作日志' : undefined,
    );
    const { tabs, activeId } = useTabsStore.getState();
    expect(tabs.map((t) => t.title)).toEqual(['用户管理', '操作日志']);
    expect(tabs.map((t) => t.path)).toEqual(['/Admin/User', '/Admin/Log']);
    expect(activeId).toBe('/Admin/Log');
  });
});
