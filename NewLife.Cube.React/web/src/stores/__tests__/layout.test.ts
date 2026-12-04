/**
 * 布局 Store 测试（B-07）
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useLayoutStore } from '@/stores/layout';

describe('useLayoutStore 布局模式', () => {
  beforeEach(() => {
    localStorage.clear();
    useLayoutStore.getState().setMode('side');
  });

  it('默认左右布局', () => {
    expect(useLayoutStore.getState().mode).toBe('side');
  });

  it('切换后持久化到 localStorage', () => {
    useLayoutStore.getState().setMode('top');
    expect(useLayoutStore.getState().mode).toBe('top');
    expect(localStorage.getItem('cube-layout-mode')).toBe('top');
  });

  it('混合布局可设置', () => {
    useLayoutStore.getState().setMode('mix');
    expect(useLayoutStore.getState().mode).toBe('mix');
  });
});
