/**
 * 统一壳层布局 Store 测试
 *
 * 覆盖：旧 side/top/mix 本地值全部回落 side、侧栏折叠偏好安全持久化。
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

describe('统一固定壳层', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('默认且唯一布局为 side', () => {
    expect(useLayoutStore.getState().mode).toBe('side');
    expect(resolveLayoutMode(null)).toBe('side');
    expect(resolveLayoutMode('top')).toBe('side');
    expect(resolveLayoutMode('mix')).toBe('side');
  });

  it.each(['top', 'mix', 'unknown'])('旧本地值 %s 刷新后仍回落到统一壳层 side', async (saved) => {
    localStorage.setItem(LAYOUT_KEY, saved);
    vi.resetModules();
    const mod = await import('@/stores/layout');
    expect(mod.useLayoutStore.getState().mode).toBe('side');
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
