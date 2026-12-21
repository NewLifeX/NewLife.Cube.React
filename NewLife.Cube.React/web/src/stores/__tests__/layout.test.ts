/**
 * 布局 Store 测试（B-07）
 *
 * 覆盖：side/top/mix 切换与持久化、非法值回落、侧栏折叠偏好安全持久化。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LAYOUT_KEY,
  SIDEBAR_COLLAPSED_KEY,
  readSidebarCollapsed,
  resolveLayoutMode,
  useLayoutStore,
  writeSidebarCollapsed,
} from '@/stores/layout';

describe('布局模式', () => {
  beforeEach(() => {
    localStorage.clear();
    useLayoutStore.getState().setMode('side');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('默认使用左右布局', () => {
    expect(useLayoutStore.getState().mode).toBe('side');
    expect(resolveLayoutMode(null)).toBe('side');
  });

  it('顶部布局和混合布局都可切换并持久化', () => {
    useLayoutStore.getState().setMode('top');
    expect(useLayoutStore.getState().mode).toBe('top');
    expect(localStorage.getItem(LAYOUT_KEY)).toBe('top');

    useLayoutStore.getState().setMode('mix');
    expect(useLayoutStore.getState().mode).toBe('mix');
    expect(localStorage.getItem(LAYOUT_KEY)).toBe('mix');
  });

  it('刷新后读取已保存布局，非法值回退左右布局', async () => {
    expect(resolveLayoutMode('side')).toBe('side');
    expect(resolveLayoutMode('top')).toBe('top');
    expect(resolveLayoutMode('mix')).toBe('mix');
    expect(resolveLayoutMode('unknown')).toBe('side');

    localStorage.setItem(LAYOUT_KEY, 'mix');
    vi.resetModules();
    const mod = await import('@/stores/layout');
    expect(mod.useLayoutStore.getState().mode).toBe('mix');
    localStorage.setItem(LAYOUT_KEY, 'unknown');
    vi.resetModules();
    const bad = await import('@/stores/layout');
    expect(bad.useLayoutStore.getState().mode).toBe('side');
  });
});

describe('侧栏折叠偏好', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('侧栏折叠偏好可保存和读取，非法值回退配置默认', () => {
    expect(readSidebarCollapsed(false)).toBe(false);
    writeSidebarCollapsed(true);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('true');
    expect(readSidebarCollapsed(false)).toBe(true);
    writeSidebarCollapsed(false);
    expect(readSidebarCollapsed(true)).toBe(false);
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, 'not-bool');
    expect(readSidebarCollapsed(true)).toBe(true);
  });

  it('存储读取异常时回落默认，写入异常不抛出', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(readSidebarCollapsed(false)).toBe(false);
    expect(() => writeSidebarCollapsed(true)).not.toThrow();
  });
});
